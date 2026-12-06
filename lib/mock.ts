import type { AgentEvent } from "./agent";
import { coerceGuide, enforceEvidence } from "./evidence";

/**
 * Local-development stand-in for the live agent (AGENT_MOCK=1). It replays a short
 * scripted run so the UI can be built and tested without an API key. Never used in production.
 */
export async function* runMockAgent(appQuery: string): AsyncGenerator<AgentEvent> {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const seen = ["https://example.com/docs/oauth", "https://example.com/docs/app-review"];
  yield { type: "status", message: `Researching ${appQuery} (mock run)` };
  await sleep(400);
  yield { type: "search", query: `${appQuery} OAuth app registration developer docs` };
  await sleep(500);
  yield { type: "results", count: 8, domains: ["example.com", "stackoverflow.com"] };
  await sleep(400);
  yield { type: "fetch", url: seen[0] };
  await sleep(500);
  yield { type: "fetched", url: seen[0], ok: true };
  yield { type: "search", query: `${appQuery} app review verification requirements` };
  await sleep(500);
  yield { type: "results", count: 6, domains: ["example.com"] };
  yield { type: "thinking", text: "Registration is self-serve; publishing to other workspaces needs a review." };
  await sleep(300);
  yield { type: "writing" };
  await sleep(700);
  const raw = {
    app: appQuery,
    website: "https://example.com",
    category: "Mock",
    consoleUrl: "https://example.com/developers",
    summary: `MOCK GUIDE for ${appQuery}. This is placeholder output for local UI testing, not real research.`,
    difficulty: { level: 3, rationale: "Mock data." },
    timeline: { buildTime: "30 minutes", approvalWait: "1–2 weeks", beforeApproval: "Up to 10 test users." },
    variants: [
      { name: "Basic scopes", when: "Read-only", level: 2, wait: "None", evidence: "sourced", sources: [seen[0]] },
      { name: "Write scopes", when: "Agent writes data", level: 3, wait: "Review", evidence: "uncertain" },
    ],
    requirements: [
      { text: "A developer account.", evidence: "sourced", sources: [seen[0]] },
      { text: "A privacy policy URL.", evidence: "sourced", sources: ["https://invented.example.org/never-seen"] },
    ],
    stages: [
      {
        title: "Register the app",
        owner: "you + agent",
        duration: "15 minutes",
        steps: [{ text: "Create an app in the developer console.", evidence: "sourced", sources: [seen[0]] }],
      },
      {
        title: "Submit for review",
        owner: "provider",
        duration: "1–2 weeks",
        steps: [{ text: "Submit the app for review.", evidence: "sourced", sources: [seen[1]] }],
      },
    ],
    gotchas: [{ text: "Tokens expire after 1 hour.", evidence: "uncertain" }],
    blockers: [{ problem: "redirect_uri mismatch", fix: "Register the exact URL.", evidence: "sourced" }],
    agentCan: ["Fill in the registration form"],
    youMust: ["Sign in and accept the terms"],
    openQuestions: ["Review timeline is unpublished."],
    sources: [{ title: "Example docs", url: seen[0] }],
  };
  const { guide, report } = enforceEvidence(coerceGuide(raw, appQuery), seen);
  guide.meta.model = "mock";
  guide.meta.verificationNotes = ["Mock run for local development: not real research."];
  yield { type: "done", guide, report, stats: { searches: 2, fetches: 1, turns: 1, seconds: 4, inputTokens: 0, outputTokens: 0 } };
}
