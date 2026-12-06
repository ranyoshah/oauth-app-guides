/**
 * JSON Schema for the agent's `submit_guide` tool. Forcing the final answer through
 * a tool call gives us structured output that renders exactly like curated guides.
 */
const evidence = {
  type: "string",
  enum: ["sourced", "uncertain"],
  description:
    "sourced = a URL you actually opened or saw in search results states this. uncertain = inferred, conflicting, community-only, or not found.",
};
const sources = {
  type: "array",
  items: { type: "string" },
  description: "Exact URLs from your search results or fetched pages. Never invent or guess URLs.",
};
const claim = {
  type: "object",
  properties: {
    text: { type: "string" },
    evidence,
    sources,
    note: { type: "string", description: "Caveat, e.g. 'docs conflict' or 'community report'." },
  },
  required: ["text", "evidence"],
};
const level = { type: "integer", minimum: 1, maximum: 5 };

export const GUIDE_SCHEMA = {
  type: "object",
  properties: {
    app: { type: "string" },
    website: { type: "string" },
    category: { type: "string" },
    consoleUrl: { type: "string", description: "Where the developer registers the OAuth app." },
    summary: {
      type: "string",
      description: "2–3 sentences: how hard, how long, the main catch. Plain language.",
    },
    difficulty: {
      type: "object",
      properties: { level, rationale: { type: "string" } },
      required: ["level", "rationale"],
    },
    timeline: {
      type: "object",
      properties: {
        buildTime: { type: "string" },
        approvalWait: { type: "string" },
        beforeApproval: { type: "string", description: "What works while waiting for approval." },
      },
      required: ["buildTime", "approvalWait", "beforeApproval"],
    },
    variants: {
      type: "array",
      description: "Paths by use case/scopes, each with its own difficulty. 2–4 items.",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          when: { type: "string" },
          level,
          wait: { type: "string" },
          evidence,
          sources,
        },
        required: ["name", "when", "level", "wait", "evidence"],
      },
    },
    requirements: { type: "array", items: claim },
    stages: {
      type: "array",
      description: "Ordered stages from registration to production. 2–4 stages, 2–4 steps each.",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          owner: { type: "string", enum: ["you", "agent", "you + agent", "provider"] },
          duration: { type: "string" },
          steps: { type: "array", items: claim },
        },
        required: ["title", "owner", "duration", "steps"],
      },
    },
    gotchas: { type: "array", items: claim },
    blockers: {
      type: "array",
      items: {
        type: "object",
        properties: { problem: { type: "string" }, fix: { type: "string" }, evidence, sources },
        required: ["problem", "fix", "evidence"],
      },
    },
    agentCan: { type: "array", items: { type: "string" } },
    youMust: { type: "array", items: { type: "string" } },
    openQuestions: { type: "array", items: { type: "string" } },
    sources: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, url: { type: "string" } },
        required: ["title", "url"],
      },
    },
  },
  required: [
    "app",
    "summary",
    "difficulty",
    "timeline",
    "variants",
    "requirements",
    "stages",
    "gotchas",
    "blockers",
    "agentCan",
    "youMust",
    "openQuestions",
    "sources",
  ],
} as const;
