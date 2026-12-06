import Anthropic from "@anthropic-ai/sdk";
import { GUIDE_SCHEMA } from "./schema";
import { systemPrompt, userPrompt } from "./prompt";
import { coerceGuide, enforceEvidence, type EvidenceReport } from "./evidence";
import type { Guide } from "./types";

export type AgentEvent =
  | { type: "status"; message: string }
  | { type: "search"; query: string }
  | { type: "results"; count: number; domains: string[] }
  | { type: "fetch"; url: string }
  | { type: "fetched"; url: string; ok: boolean }
  | { type: "thinking"; text: string }
  | { type: "writing" }
  | { type: "done"; guide: Guide; report: EvidenceReport; stats: RunStats; id?: string }
  | { type: "error"; message: string };

export interface RunStats {
  searches: number;
  fetches: number;
  turns: number;
  seconds: number;
  inputTokens: number;
  outputTokens: number;
}

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const SEARCH_TOOL = process.env.ANTHROPIC_WEB_SEARCH_TOOL || "web_search_20260318";
const FETCH_TOOL = process.env.ANTHROPIC_WEB_FETCH_TOOL || "web_fetch_20260318";
/** Leave headroom under the serverless function limit (maxDuration = 300s). */
const SOFT_DEADLINE_MS = 190_000;
const MAX_TURNS = 8;

function domainOf(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}

/**
 * Runs the research agent and yields progress events as they happen.
 * One Messages API conversation: Claude uses server-side web_search / web_fetch
 * (executed by Anthropic), then must call our client tool `submit_guide`.
 */
export async function* runAgent(appQuery: string, signal?: AbortSignal): AsyncGenerator<AgentEvent> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    yield { type: "error", message: "Live generation isn't configured: ANTHROPIC_API_KEY is not set on the server." };
    return;
  }
  const client = new Anthropic({ apiKey });
  const started = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  const seenUrls: string[] = [];
  const stats: RunStats = { searches: 0, fetches: 0, turns: 0, seconds: 0, inputTokens: 0, outputTokens: 0 };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tools: any[] = [
    { type: SEARCH_TOOL, name: "web_search", max_uses: 8 },
    { type: FETCH_TOOL, name: "web_fetch", max_uses: 5, max_content_tokens: 8000 },
    {
      name: "submit_guide",
      description: "Submit the finished OAuth setup guide. Call exactly once, after research.",
      input_schema: GUIDE_SCHEMA,
    },
  ];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const messages: any[] = [{ role: "user", content: userPrompt(appQuery) }];
  let forceSubmit = false;

  yield { type: "status", message: `Researching ${appQuery} with ${MODEL}` };

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (signal?.aborted) return;
    stats.turns++;
    if (Date.now() - started > SOFT_DEADLINE_MS) forceSubmit = true;

    // Events from the SDK callbacks are queued, then yielded from this generator.
    const queue: AgentEvent[] = [];
    let wake: (() => void) | null = null;
    const push = (e: AgentEvent) => {
      queue.push(e);
      wake?.();
    };

    const stream = client.messages.stream(
      {
        model: MODEL,
        max_tokens: 16000,
        system: systemPrompt(today),
        tools,
        messages,
        ...(forceSubmit ? { tool_choice: { type: "tool", name: "submit_guide" } } : {}),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
      { signal },
    );

    stream.on("streamEvent", (ev) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const e = ev as any;
      if (e.type === "content_block_start" && e.content_block?.type === "tool_use" && e.content_block?.name === "submit_guide") {
        push({ type: "writing" });
      }
    });

    stream.on("contentBlock", (block) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const b = block as any;
      if (b.type === "server_tool_use" && b.name === "web_search") {
        stats.searches++;
        push({ type: "search", query: String(b.input?.query ?? "") });
      } else if (b.type === "server_tool_use" && b.name === "web_fetch") {
        push({ type: "fetch", url: String(b.input?.url ?? "") });
      } else if (b.type === "web_search_tool_result") {
        const results = Array.isArray(b.content) ? b.content : [];
        const urls: string[] = results.map((r: { url?: string }) => r.url).filter(Boolean);
        seenUrls.push(...urls);
        push({ type: "results", count: urls.length, domains: Array.from(new Set(urls.map(domainOf))).slice(0, 5) });
      } else if (b.type === "web_fetch_tool_result") {
        const url = b.content?.url;
        const ok = b.content?.type === "web_fetch_result";
        if (ok && url) {
          seenUrls.push(url);
          stats.fetches++;
        }
        push({ type: "fetched", url: url ?? "", ok });
      } else if (b.type === "text" && typeof b.text === "string" && b.text.trim()) {
        push({ type: "thinking", text: b.text.trim().slice(0, 280) });
      }
    });

    stream.on("error", () => {
      /* surfaced through finalMessage() below */
    });
    const done = stream.finalMessage().finally(() => wake?.());

    // Drain events while the request is in flight.
    let finished = false;
    done.then(
      () => (finished = true),
      () => (finished = true),
    );
    while (!finished || queue.length) {
      if (queue.length) {
        yield queue.shift()!;
        continue;
      }
      await new Promise<void>((r) => {
        wake = r;
        setTimeout(r, 500);
      });
      wake = null;
    }

    let msg;
    try {
      msg = await done;
    } catch (err) {
      const m = err instanceof Error ? err.message : String(err);
      yield { type: "error", message: `Model request failed: ${m}` };
      return;
    }
    stats.inputTokens += msg.usage?.input_tokens ?? 0;
    stats.outputTokens += msg.usage?.output_tokens ?? 0;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const submit = (msg.content as any[]).find((b) => b.type === "tool_use" && b.name === "submit_guide");
    if (submit) {
      stats.seconds = Math.round((Date.now() - started) / 1000);
      const coerced = coerceGuide(submit.input, appQuery);
      const { guide, report } = enforceEvidence(coerced, seenUrls);
      guide.meta.model = MODEL;
      guide.meta.verificationNotes = [
        `Generated by an AI research agent on ${today} from ${stats.searches} searches and ${stats.fetches} page fetches. Not tested in the provider's console and not reviewed by a person.`,
        ...(report.downgradedUnseenSource + report.downgradedNoSource > 0
          ? [
              `${report.downgradedUnseenSource + report.downgradedNoSource} claim(s) were automatically downgraded to "uncertain" because they lacked a source the agent actually opened.`,
            ]
          : []),
      ];
      yield { type: "done", guide, report, stats };
      return;
    }

    messages.push({ role: "assistant", content: msg.content });
    if (msg.stop_reason === "pause_turn") {
      // Long server-tool turn: send it back unchanged to let Claude continue.
      continue;
    }
    // Ended without submitting (end_turn / max_tokens): make the next turn submit.
    messages.push({
      role: "user",
      content: "Research is complete. Call submit_guide now with the full guide, following the evidence rules.",
    });
    forceSubmit = true;
  }
  yield { type: "error", message: "The agent didn't produce a guide within its turn limit. Try again." };
}
