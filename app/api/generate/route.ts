import { runAgent, type AgentEvent } from "@/lib/agent";
import { runGeminiAgent } from "@/lib/gemini";
import { runMockAgent } from "@/lib/mock";

/**
 * Which research agent runs: AGENT_PROVIDER forces one ("anthropic" | "gemini");
 * otherwise Claude if ANTHROPIC_API_KEY is set, else free-tier Gemini if GEMINI_API_KEY is set.
 */
function pickAgent(app: string, signal: AbortSignal): AsyncGenerator<AgentEvent> {
  if (process.env.AGENT_MOCK) return runMockAgent(app);
  const forced = process.env.AGENT_PROVIDER?.toLowerCase();
  if (forced === "gemini") return runGeminiAgent(app, signal);
  if (forced === "anthropic") return runAgent(app, signal);
  if (process.env.ANTHROPIC_API_KEY) return runAgent(app, signal);
  if (process.env.GEMINI_API_KEY) return runGeminiAgent(app, signal);
  return (async function* () {
    yield {
      type: "error" as const,
      message:
        "Live generation isn't configured. Add GEMINI_API_KEY (free, from aistudio.google.com) or ANTHROPIC_API_KEY in the server's environment variables.",
    };
  })();
}
import { slugify } from "@/lib/guides";
import { latestFor, saveGuide } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Research runs take 1–3 minutes; Vercel allows up to 300s on all plans with Fluid compute. */
export const maxDuration = 300;

/**
 * POST { app: string, fresh?: boolean } → Server-Sent Events stream of AgentEvent.
 * Returns a recent cached guide unless fresh=true.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { app?: string; fresh?: boolean };
  const app = (body.app ?? "").trim().slice(0, 120);
  if (!app) return Response.json({ error: "Missing app name" }, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: AgentEvent | { type: "cached"; id: string }) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      };
      // Comment lines keep proxies from closing an idle connection during long tool calls.
      const keepAlive = setInterval(() => controller.enqueue(encoder.encode(`: ping\n\n`)), 15000);
      try {
        if (!body.fresh) {
          const cached = await latestFor(slugify(app)).catch(() => undefined);
          if (cached) {
            send({ type: "cached", id: cached.id });
            return;
          }
        }
        const agent = pickAgent(app, req.signal);
        for await (const ev of agent) {
          if (ev.type === "done") {
            // Models sometimes name the guide "Zoom OAuth App" or "Slack API": keep just the app name.
            // If the model's name starts with what the user typed, use the user's wording.
            const named = (ev.guide.app || app).trim();
            ev.guide.app = named.toLowerCase().startsWith(app.toLowerCase())
              ? app
              : named.replace(/\s+(OAuth\s+App|OAuth|API|Integration)s?$/i, "").trim() || app;
            ev.guide.slug = slugify(ev.guide.app || app);
            ev.id = await saveGuide(ev.guide).catch(() => undefined);
          }
          send(ev);
        }
      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        clearInterval(keepAlive);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
