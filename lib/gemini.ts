import { GUIDE_SCHEMA } from "./schema";
import { coerceGuide, enforceEvidence } from "./evidence";
import type { AgentEvent, RunStats } from "./agent";

/**
 * Free alternative to the Claude agent: Gemini 2.5 Flash on the Gemini API free tier,
 * which includes Grounding with Google Search (shared daily allowance on 2.5 Flash/Flash-Lite).
 *
 * Two calls, because Gemini 2.5 can't combine search tools with a response schema:
 *   1. Research: google_search (+ url_context to read pages) → notes, with grounding metadata.
 *   2. Format: no tools, JSON schema output → the same guide format as the Claude agent.
 * The evidence check is the same: only URLs that came back in grounding metadata can be cited.
 */

const BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

type Part = { text?: string; thought?: boolean };
interface GroundingChunk {
  web?: { uri?: string; title?: string };
}
interface GroundingSupport {
  segment?: { startIndex?: number; endIndex?: number; text?: string };
  groundingChunkIndices?: number[];
}
interface Candidate {
  content?: { parts?: Part[] };
  finishReason?: string;
  groundingMetadata?: {
    webSearchQueries?: string[];
    groundingChunks?: GroundingChunk[];
    groundingSupports?: GroundingSupport[];
    searchEntryPoint?: { renderedContent?: string };
  };
  urlContextMetadata?: { urlMetadata?: { retrievedUrl?: string; urlRetrievalStatus?: string }[] };
}
interface GenerateResponse {
  candidates?: Candidate[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  error?: { message?: string; status?: string };
}

async function generate(apiKey: string, body: unknown, signal?: AbortSignal): Promise<GenerateResponse> {
  const res = await fetch(`${BASE}/v1beta/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(body),
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as GenerateResponse;
  if (!res.ok) {
    const msg = data.error?.message || `HTTP ${res.status}`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

function textOf(c?: Candidate): string {
  return (c?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
}

function domainOf(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}

/** Grounding chunk URIs are Google redirect links; follow one hop to get the real page URL. */
async function resolveRedirect(uri: string): Promise<string> {
  if (!/grounding-api-redirect|vertexaisearch\.cloud\.google\.com/.test(uri)) return uri;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(uri, { method: "GET", redirect: "manual", signal: ctrl.signal });
    clearTimeout(t);
    const loc = res.headers.get("location");
    return loc && /^https?:\/\//.test(loc) ? loc : uri;
  } catch {
    return uri;
  }
}

/** Inserts [n] markers after each grounded segment so the formatter knows which source backs what. */
function annotate(text: string, supports: GroundingSupport[], chunkNumber: (i: number) => number | undefined): string {
  const buf = Buffer.from(text, "utf8");
  const inserts = supports
    .filter((s) => typeof s.segment?.endIndex === "number" && s.groundingChunkIndices?.length)
    .map((s) => ({
      at: Math.min(s.segment!.endIndex!, buf.length),
      tag: Array.from(new Set(s.groundingChunkIndices!.map(chunkNumber).filter((n): n is number => n !== undefined)))
        .map((n) => `[${n}]`)
        .join(""),
    }))
    .filter((x) => x.tag)
    .sort((a, b) => b.at - a.at);
  let out = buf;
  for (const ins of inserts) {
    out = Buffer.concat([out.subarray(0, ins.at), Buffer.from(ins.tag), out.subarray(ins.at)]);
  }
  return out.toString("utf8");
}

function researchPrompt(app: string, today: string): string {
  return `Today is ${today}. Research how a developer registers their own OAuth app with ${app} and gets it approved, so that an AI agent's end users can connect their ${app} accounts.

Use Google Search, and read the provider's official developer docs and changelogs (open the most important pages). Find and write down, with specifics (numbers, dates, names of settings):
1. Whether ${app} supports OAuth 2.0 for third-party apps at all, and where apps are registered (console URL), app types and required fields (redirect URIs, homepage, privacy policy, company page, etc.).
2. What triggers review or verification: specific scopes, marketplace listing, partner programs, numbers of users or installs.
3. Timelines: hands-on setup time vs waiting on the provider. Use the provider's own estimates; otherwise say they're unpublished.
4. What works BEFORE approval (test users, install caps, development mode, rate limits for unreviewed apps).
5. Costs (security assessments, paid tiers), token lifetimes and refresh tokens.
6. Common blockers and how to get past them.
7. Recent changes (last 12–18 months) to any of the above.
8. Anything sources disagree on, or that you couldn't find.

Write detailed research notes as plain text organised by those 8 headings. Prefer official sources; mark anything from forums or blogs as "community report". Don't invent URLs or numbers.`;
}

function formatPrompt(app: string, today: string, notes: string, sources: { n: number; title: string; url: string }[]): string {
  const list = sources.map((s) => `[${s.n}] ${s.title}: ${s.url}`).join("\n");
  return `Today is ${today}. Turn these research notes about registering and getting approval for an OAuth app with ${app} into a setup guide for a developer building an AI agent.

## Rules
- Difficulty scale (use exactly): 1 Trivial = self-serve, no review, minutes. 2 Easy = self-serve; review only for optional extras like a marketplace listing. 3 Moderate = works immediately but capped (users/installs/rate limits) until reviewed. 4 Hard = mandatory review before real users; weeks; may cost money. 5 Gated = depends on partner/vetting approval that can be refused, or no third-party OAuth.
- Difficulty depends on scopes and use case: give 2–4 variants. The headline difficulty is for the most likely AI-agent use case (an agent that reads and acts on the user's data).
- evidence "sourced" only when a numbered source below supports the claim; put that source's exact URL in "sources". Otherwise "uncertain", with a short note. Never invent URLs: use only URLs from the list below.
- Notes marked "community report", or where sources disagree, are "uncertain" with a note.
- Put genuine unknowns in openQuestions.
- 2–4 stages with 2–4 short steps each, owner one of: you, agent, you + agent, provider.
- agentCan: what an AI agent could do for the developer (fill forms, draft justifications, check settings). youMust: what only the human can do (sign in, accept terms, pay, record videos, deal with admins).
- Concise and concrete: short steps, real numbers, no filler.

## Sources
${list || "(none returned)"}

## Research notes (numbers in brackets refer to the sources above)
${notes}`;
}

export async function* runGeminiAgent(appQuery: string, signal?: AbortSignal): AsyncGenerator<AgentEvent> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    yield { type: "error", message: "Live generation isn't configured: GEMINI_API_KEY is not set on the server." };
    return;
  }
  const started = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  const stats: RunStats = { searches: 0, fetches: 0, turns: 0, seconds: 0, inputTokens: 0, outputTokens: 0 };

  yield { type: "status", message: `Researching ${appQuery} with ${MODEL} and Google Search` };

  // 1. Research with grounding. URL context lets the model read pages; drop it if the key/tier refuses it.
  const researchBody = (withUrlContext: boolean) => ({
    contents: [{ role: "user", parts: [{ text: researchPrompt(appQuery, today) }] }],
    tools: withUrlContext ? [{ google_search: {} }, { url_context: {} }] : [{ google_search: {} }],
    generationConfig: { temperature: 0.2 },
  });
  let research: GenerateResponse;
  try {
    stats.turns++;
    research = await generate(apiKey, researchBody(true), signal);
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 400) {
      yield { type: "thinking", text: "Page reading isn't available on this key; continuing with search only." };
      try {
        stats.turns++;
        research = await generate(apiKey, researchBody(false), signal);
      } catch (err2) {
        yield { type: "error", message: `Gemini research request failed: ${(err2 as Error).message}` };
        return;
      }
    } else {
      const hint = e.status === 429 ? " The free tier's daily or per-minute limit was reached; try again in a minute." : "";
      yield { type: "error", message: `Gemini research request failed: ${e.message}.${hint}` };
      return;
    }
  }

  const cand = research.candidates?.[0];
  const gm = cand?.groundingMetadata;
  stats.inputTokens += research.usageMetadata?.promptTokenCount ?? 0;
  stats.outputTokens += research.usageMetadata?.candidatesTokenCount ?? 0;

  for (const q of gm?.webSearchQueries ?? []) {
    stats.searches++;
    yield { type: "search", query: q };
  }

  // Resolve grounding redirect links to the real pages.
  const chunks = gm?.groundingChunks ?? [];
  const resolved = await Promise.all(
    chunks.map(async (c) => ({ title: c.web?.title || "", url: c.web?.uri ? await resolveRedirect(c.web.uri) : "" })),
  );
  // Number unique URLs.
  const sources: { n: number; title: string; url: string }[] = [];
  const chunkToN = new Map<number, number>();
  resolved.forEach((r, i) => {
    if (!r.url) return;
    let s = sources.find((x) => x.url === r.url);
    if (!s) {
      s = { n: sources.length + 1, title: r.title || domainOf(r.url), url: r.url };
      sources.push(s);
    }
    chunkToN.set(i, s.n);
  });
  if (sources.length) {
    yield { type: "results", count: sources.length, domains: Array.from(new Set(sources.map((s) => domainOf(s.url)))).slice(0, 6) };
  }

  // Pages read through URL context count as seen sources too.
  for (const m of cand?.urlContextMetadata?.urlMetadata ?? []) {
    if (!m.retrievedUrl) continue;
    stats.fetches++;
    const ok = !m.urlRetrievalStatus || /SUCCESS/.test(m.urlRetrievalStatus);
    yield { type: "fetch", url: m.retrievedUrl };
    yield { type: "fetched", url: m.retrievedUrl, ok };
    if (ok && !sources.some((s) => s.url === m.retrievedUrl)) {
      sources.push({ n: sources.length + 1, title: domainOf(m.retrievedUrl), url: m.retrievedUrl });
    }
  }

  const rawNotes = textOf(cand);
  if (!rawNotes.trim()) {
    yield { type: "error", message: `Gemini returned no research notes (finish reason: ${cand?.finishReason ?? "unknown"}). Try again.` };
    return;
  }
  const notes = annotate(rawNotes, gm?.groundingSupports ?? [], (i) => chunkToN.get(i));
  const firstLine = rawNotes.split("\n").find((l) => l.trim().length > 40);
  if (firstLine) yield { type: "thinking", text: firstLine.trim().slice(0, 280) };

  // 2. Format into the guide schema (no tools, JSON output).
  yield { type: "writing" };
  const formatBody = (withSchema: boolean) => ({
    contents: [{ role: "user", parts: [{ text: formatPrompt(appQuery, today, notes, sources) }] }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
      ...(withSchema ? { responseJsonSchema: GUIDE_SCHEMA } : {}),
    },
  });
  let formatted: GenerateResponse;
  try {
    stats.turns++;
    formatted = await generate(apiKey, formatBody(true), signal);
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status !== 400) {
      yield { type: "error", message: `Gemini formatting request failed: ${e.message}` };
      return;
    }
    // Older API versions reject responseJsonSchema: fall back to JSON mode with the schema in the prompt.
    try {
      stats.turns++;
      const body = formatBody(false);
      body.contents[0].parts[0].text += `\n\n## Output JSON schema\n${JSON.stringify(GUIDE_SCHEMA)}`;
      formatted = await generate(apiKey, body, signal);
    } catch (err2) {
      yield { type: "error", message: `Gemini formatting request failed: ${(err2 as Error).message}` };
      return;
    }
  }
  stats.inputTokens += formatted.usageMetadata?.promptTokenCount ?? 0;
  stats.outputTokens += formatted.usageMetadata?.candidatesTokenCount ?? 0;

  let raw: unknown;
  try {
    const t = textOf(formatted.candidates?.[0]).trim().replace(/^```(?:json)?\s*/, "").replace(/```$/, "");
    raw = JSON.parse(t);
  } catch {
    yield { type: "error", message: "Gemini returned a guide that wasn't valid JSON. Try again." };
    return;
  }

  const { guide, report } = enforceEvidence(
    coerceGuide(raw, appQuery),
    sources.map((s) => s.url),
  );
  // If the model listed no sources, list what grounding actually returned.
  if (guide.sources.length === 0) guide.sources = sources.slice(0, 12).map((s) => ({ title: s.title, url: s.url }));
  stats.seconds = Math.round((Date.now() - started) / 1000);
  guide.meta.model = MODEL;
  guide.meta.searchSuggestionsHtml = gm?.searchEntryPoint?.renderedContent;
  guide.meta.verificationNotes = [
    `Generated by an AI research agent (${MODEL} with Grounding with Google Search) on ${today} from ${stats.searches} searches and ${sources.length} sources. Not tested in the provider's console and not reviewed by a person.`,
    ...(report.downgradedUnseenSource + report.downgradedNoSource > 0
      ? [
          `${report.downgradedUnseenSource + report.downgradedNoSource} claim(s) were automatically downgraded to "uncertain" because they lacked a source the agent actually retrieved.`,
        ]
      : []),
  ];
  yield { type: "done", guide, report, stats };
}
