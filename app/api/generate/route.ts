import { runAgent, type AgentEvent } from "@/lib/agent";
import { runMockAgent } from "@/lib/mock";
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
        const agent = process.env.AGENT_MOCK ? runMockAgent(app) : runAgent(app, req.signal);
        for await (const ev of agent) {
          if (ev.type === "done") {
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
