import { GUIDE_SCHEMA } from "./schema";
import { coerceGuide, enforceEvidence } from "./evidence";
import type { AgentEvent, RunStats } from "./agent";

/**
 * Free alternative to the Claude agent, on the Gemini API free tier.
 *
 * Google changes which models new keys can use, and which free models include
 * Grounding with Google Search, so this agent adapts instead of failing:
 *  - Models are tried in order (GEMINI_MODEL first if set); a model "no longer available"
 *    to this key is skipped.
 *  - Research mode, best first:
 *      search: Grounding with Google Search (+ URL context to read pages).
 *      read:   no search on this model/tier, so the model names the official doc URLs it
 *              expects, and URL context actually reads them. Only pages that load count as sources.
 *      memory: no web access at all. The guide is written from model knowledge, and the
 *              evidence check marks every claim uncertain.
 *  - Then a formatting call turns the notes into the guide schema (JSON output).
 * The evidence check is the same as the Claude agent: only retrieved URLs can be cited.
 */

const BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
const MODELS = process.env.GEMINI_MODEL
  ? [process.env.GEMINI_MODEL]
  : ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-3.5-flash-lite", "gemini-3.5-flash"];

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
type ApiError = Error & { status?: number };

async function generate(apiKey: string, model: string, body: unknown, signal?: AbortSignal): Promise<GenerateResponse> {
  const res = await fetch(`${BASE}/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(body),
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as GenerateResponse;
  if (!res.ok) {
    const err = new Error(data.error?.message || `HTTP ${res.status}`) as ApiError;
    err.status = res.status;
    throw err;
  }
  return data;
}

/** This key can't use this model at all (retired for new users, unknown model, etc.). */
function modelUnavailable(e: ApiError): boolean {
  return e.status === 404 || /no longer available|not found|is not supported|unsupported model|does not exist/i.test(e.message);
}
function isAuthError(e: ApiError): boolean {
  return e.status === 401 || /API key not valid|API_KEY_INVALID|permission denied/i.test(e.message);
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

const TOPICS = (app: string) => `1. Whether ${app} supports OAuth 2.0 for third-party apps at all, and where apps are registered (console URL), app types and required fields (redirect URIs, homepage, privacy policy, company page, etc.).
2. What triggers review or verification: specific scopes, marketplace listing, partner programs, numbers of users or installs.
3. Timelines: hands-on setup time vs waiting on the provider. Use the provider's own estimates; otherwise say they're unpublished.
4. What works BEFORE approval (test users, install caps, development mode, rate limits for unreviewed apps).
5. Costs (security assessments, paid tiers), token lifetimes and refresh tokens.
6. Common blockers and how to get past them.
7. Recent changes (last 12–18 months) to any of the above.
8. Anything sources disagree on, or that you couldn't find.`;

function researchPrompt(app: string, today: string): string {
  return `Today is ${today}. Research how a developer registers their own OAuth app with ${app} and gets it approved, so that an AI agent's end users can connect their ${app} accounts.

Use Google Search, and read the provider's official developer docs and changelogs (open the most important pages). Find and write down, with specifics (numbers, dates, names of settings):
${TOPICS(app)}

Write detailed research notes as plain text organised by those 8 headings. Prefer official sources; mark anything from forums or blogs as "community report". Don't invent URLs or numbers.`;
}

function urlGuessPrompt(app: string): string {
  return `List up to 8 URLs of ${app}'s OFFICIAL developer documentation pages most likely to explain: registering an OAuth app, OAuth scopes, app review/verification/marketplace publishing, and rate limits. Use the provider's own domains only (no blogs or forums). Return JSON: {"urls": ["https://..."]}.`;
}

function readPrompt(app: string, today: string, urls: string[]): string {
  return `Today is ${today}. Read these official ${app} developer pages and research how a developer registers their own OAuth app with ${app} and gets it approved, so that an AI agent's end users can connect their ${app} accounts:
${urls.join("\n")}

From what those pages actually say, write down with specifics (numbers, dates, names of settings):
${TOPICS(app)}

Write detailed research notes as plain text organised by those 8 headings. After each fact, put the URL of the page it came from in brackets. If a page didn't load or didn't cover something, say so. Don't invent URLs or numbers.`;
}

function memoryPrompt(app: string, today: string): string {
  return `Today is ${today}. From your own knowledge (no web access is available), write research notes on how a developer registers their own OAuth app with ${app} and gets it approved, so that an AI agent's end users can connect their ${app} accounts. Cover:
${TOPICS(app)}

Be explicit about what you're unsure of and what may have changed since your training data. Don't invent URLs or numbers.`;
}

function formatPrompt(app: string, today: string, notes: string, sources: { n: number; title: string; url: string }[]): string {
  const list = sources.map((s) => `[${s.n}] ${s.title}: ${s.url}`).join("\n");
  return `Today is ${today}. Turn these research notes about registering and getting approval for an OAuth app with ${app} into a setup guide for a developer building an AI agent.

## Rules
- Difficulty scale (use exactly): 1 Trivial = self-serve, no review, minutes. 2 Easy = self-serve; review only for optional extras like a marketplace listing. 3 Moderate = works immediately but capped (users/installs/rate limits) until reviewed. 4 Hard = mandatory review before real users; weeks; may cost money. 5 Gated = depends on partner/vetting approval that can be refused, or no third-party OAuth.
- Difficulty depends on scopes and use case: give 2–4 variants. The headline difficulty is for the most likely AI-agent use case (an agent that reads and acts on the user's data).
- evidence "sourced" only when a source below supports the claim; put that source's exact URL in "sources". Otherwise "uncertain", with a short note. Never invent URLs: use only URLs from the list below.
- Notes marked "community report", or where sources disagree, are "uncertain" with a note.
- Put genuine unknowns in openQuestions.
- 2–4 stages with 2–4 short steps each, owner one of: you, agent, you + agent, provider.
- agentCan: what an AI agent could do for the developer (fill forms, draft justifications, check settings). youMust: what only the human can do (sign in, accept terms, pay, record videos, deal with admins).
- Concise and concrete: short steps, real numbers, no filler.

## Sources
${list || "(none: no web pages were retrieved, so every claim must be \"uncertain\")"}

## Research notes (numbers in brackets refer to the sources above)
${notes}`;
}

type Mode = "search" | "read" | "memory";
type Source = { n: number; title: string; url: string };

export async function* runGeminiAgent(appQuery: string, signal?: AbortSignal): AsyncGenerator<AgentEvent> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    yield { type: "error", message: "Live generation isn't configured: GEMINI_API_KEY is not set on the server." };
    return;
  }
  const started = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  const stats: RunStats = { searches: 0, fetches: 0, turns: 0, seconds: 0, inputTokens: 0, outputTokens: 0 };
  const count = (r: GenerateResponse) => {
    stats.turns++;
    stats.inputTokens += r.usageMetadata?.promptTokenCount ?? 0;
    stats.outputTokens += r.usageMetadata?.candidatesTokenCount ?? 0;
  };

  const sources: Source[] = [];
  const addSource = (url: string, title?: string): Source => {
    let s = sources.find((x) => x.url === url);
    if (!s) {
      s = { n: sources.length + 1, title: title || domainOf(url), url };
      sources.push(s);
    }
    return s;
  };

  let model = "";
  let mode: Mode = "search";
  let research: GenerateResponse | undefined;
  let notes = "";
  let suggestionsHtml: string | undefined;
  const fail = (m: string): AgentEvent => ({ type: "error", message: m });

  // ---- Pick a model and the best research mode it allows ----
  for (const m of MODELS) {
    model = m;
    yield { type: "status", message: `Researching ${appQuery} with ${m} and Google Search` };
    try {
      research = await generate(
        apiKey,
        m,
        {
          contents: [{ role: "user", parts: [{ text: researchPrompt(appQuery, today) }] }],
          tools: [{ google_search: {} }, { url_context: {} }],
          generationConfig: { temperature: 0.2 },
        },
        signal,
      );
      mode = "search";
      break;
    } catch (err) {
      const e = err as ApiError;
      if (isAuthError(e)) return yield fail(`Gemini rejected the API key: ${e.message}`);
      if (modelUnavailable(e)) {
        yield { type: "thinking", text: `${m} isn't available to this key; trying the next model.` };
        continue;
      }
      // Model exists but search (or search + URL context) isn't allowed here: try search alone, then reading pages.
      try {
        research = await generate(
          apiKey,
          m,
          {
            contents: [{ role: "user", parts: [{ text: researchPrompt(appQuery, today) }] }],
            tools: [{ google_search: {} }],
            generationConfig: { temperature: 0.2 },
          },
          signal,
        );
        mode = "search";
        break;
      } catch {
        yield { type: "thinking", text: `Google Search isn't included for ${m} on this key's tier; reading official docs directly instead.` };
        mode = "read";
        break;
      }
    }
  }
  if (!research && mode === "search") {
    return yield fail("None of the Gemini models this app tries are available to this API key. Set GEMINI_MODEL to a model your key can use.");
  }

  if (mode === "search" && research) {
    count(research);
    const cand = research.candidates?.[0];
    const gm = cand?.groundingMetadata;
    suggestionsHtml = gm?.searchEntryPoint?.renderedContent;
    for (const q of gm?.webSearchQueries ?? []) {
      stats.searches++;
      yield { type: "search", query: q };
    }
    const chunks = gm?.groundingChunks ?? [];
    const resolved = await Promise.all(
      chunks.map(async (c) => ({ title: c.web?.title || "", url: c.web?.uri ? await resolveRedirect(c.web.uri) : "" })),
    );
    const chunkToN = new Map<number, number>();
    resolved.forEach((r, i) => {
      if (r.url) chunkToN.set(i, addSource(r.url, r.title).n);
    });
    if (sources.length) {
      yield { type: "results", count: sources.length, domains: Array.from(new Set(sources.map((s) => domainOf(s.url)))).slice(0, 6) };
    }
    for (const u of cand?.urlContextMetadata?.urlMetadata ?? []) {
      if (!u.retrievedUrl) continue;
      const ok = !u.urlRetrievalStatus || /SUCCESS/.test(u.urlRetrievalStatus);
      if (ok) stats.fetches++;
      yield { type: "fetch", url: u.retrievedUrl };
      yield { type: "fetched", url: u.retrievedUrl, ok };
      if (ok) addSource(u.retrievedUrl);
    }
    const raw = textOf(cand);
    notes = annotate(raw, gm?.groundingSupports ?? [], (i) => chunkToN.get(i));
    if (!raw.trim()) return yield fail(`Gemini returned no research notes (finish reason: ${cand?.finishReason ?? "unknown"}). Try again.`);
  }

  if (mode === "read") {
    // 1. Ask for the official doc URLs the model expects. 2. Actually read them with URL context.
    let guessed: string[] = [];
    try {
      const r = await generate(
        apiKey,
        model,
        {
          contents: [{ role: "user", parts: [{ text: urlGuessPrompt(appQuery) }] }],
          generationConfig: { temperature: 0, responseMimeType: "application/json" },
        },
        signal,
      );
      count(r);
      const j = JSON.parse(textOf(r.candidates?.[0]) || "{}") as { urls?: string[] };
      guessed = (j.urls ?? []).filter((u) => /^https:\/\//.test(u)).slice(0, 8);
    } catch {
      guessed = [];
    }
    if (guessed.length) {
      yield { type: "thinking", text: `Reading ${guessed.length} official documentation pages.` };
      try {
        const r = await generate(
          apiKey,
          model,
          {
            contents: [{ role: "user", parts: [{ text: readPrompt(appQuery, today, guessed) }] }],
            tools: [{ url_context: {} }],
            generationConfig: { temperature: 0.2 },
          },
          signal,
        );
        count(r);
        const cand = r.candidates?.[0];
        for (const u of cand?.urlContextMetadata?.urlMetadata ?? []) {
          if (!u.retrievedUrl) continue;
          const ok = !u.urlRetrievalStatus || /SUCCESS/.test(u.urlRetrievalStatus);
          if (ok) stats.fetches++;
          yield { type: "fetch", url: u.retrievedUrl };
          yield { type: "fetched", url: u.retrievedUrl, ok };
          if (ok) addSource(u.retrievedUrl);
        }
        notes = textOf(cand);
      } catch {
        notes = "";
      }
    }
    if (!notes.trim() || sources.length === 0) {
      mode = "memory";
      yield { type: "thinking", text: "Couldn't read any pages; writing from model knowledge. Every claim will be marked uncertain." };
    }
  }

  if (mode === "memory") {
    sources.length = 0;
    try {
      const r = await generate(
        apiKey,
        model,
        { contents: [{ role: "user", parts: [{ text: memoryPrompt(appQuery, today) }] }], generationConfig: { temperature: 0.2 } },
        signal,
      );
      count(r);
      notes = textOf(r.candidates?.[0]);
    } catch (err) {
      return yield fail(`Gemini request failed: ${(err as Error).message}`);
    }
    if (!notes.trim()) return yield fail("Gemini returned no research notes. Try again.");
  }

  const firstLine = notes.split("\n").find((l) => l.trim().length > 40);
  if (firstLine) yield { type: "thinking", text: firstLine.trim().slice(0, 280) };

  // ---- Format into the guide schema (no tools, JSON output) ----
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
    formatted = await generate(apiKey, model, formatBody(true), signal);
  } catch (err) {
    const e = err as ApiError;
    if (e.status !== 400) return yield fail(`Gemini formatting request failed: ${e.message}`);
    // Some API versions reject responseJsonSchema: JSON mode with the schema in the prompt instead.
    try {
      const body = formatBody(false);
      body.contents[0].parts[0].text += `\n\n## Output JSON schema\n${JSON.stringify(GUIDE_SCHEMA)}`;
      formatted = await generate(apiKey, model, body, signal);
    } catch (err2) {
      return yield fail(`Gemini formatting request failed: ${(err2 as Error).message}`);
    }
  }
  count(formatted);

  let raw: unknown;
  try {
    const t = textOf(formatted.candidates?.[0]).trim().replace(/^```(?:json)?\s*/, "").replace(/```$/, "");
    raw = JSON.parse(t);
  } catch {
    return yield fail("Gemini returned a guide that wasn't valid JSON. Try again.");
  }

  const { guide, report } = enforceEvidence(
    coerceGuide(raw, appQuery),
    sources.map((s) => s.url),
  );
  if (guide.sources.length === 0) guide.sources = sources.slice(0, 12).map((s) => ({ title: s.title, url: s.url }));
  stats.seconds = Math.round((Date.now() - started) / 1000);
  guide.meta.model = model;
  guide.meta.searchSuggestionsHtml = suggestionsHtml;
  const how =
    mode === "search"
      ? `${model} with Grounding with Google Search, from ${stats.searches} searches and ${sources.length} sources`
      : mode === "read"
        ? `${model} reading ${sources.length} official documentation page(s) (web search isn't available on this free tier)`
        : `${model} from model knowledge only: no web pages could be retrieved, so every claim is marked uncertain`;
  guide.meta.verificationNotes = [
    `Generated by an AI research agent on ${today}: ${how}. Not tested in the provider's console and not reviewed by a person.`,
    ...(report.downgradedUnseenSource + report.downgradedNoSource > 0
      ? [
          `${report.downgradedUnseenSource + report.downgradedNoSource} claim(s) were automatically downgraded to "uncertain" because they lacked a source the agent actually retrieved.`,
        ]
      : []),
  ];
  yield { type: "done", guide, report, stats };
}
