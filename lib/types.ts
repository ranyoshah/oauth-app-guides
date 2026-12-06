/**
 * The guide format. Every curated guide (data/guides/*.json) and every
 * agent-generated guide uses this same shape, so both render identically.
 */

/** How well-supported a claim is. Shown as a badge next to every claim. */
export type Evidence =
  | "tested" // we attempted this step in the provider's console and saw it ourselves
  | "sourced" // stated by a linked source (official docs preferred)
  | "uncertain"; // inferred, sources conflict, or no source found

export interface Claim {
  text: string;
  evidence: Evidence;
  /** URLs backing the claim. "sourced" claims must have at least one. */
  sources?: string[];
  /** Optional caveat: e.g. "docs conflict", "community report, not official". */
  note?: string;
}

/**
 * 1 Trivial  — self-serve, no review, minutes
 * 2 Easy     — self-serve; review only for optional extras (e.g. marketplace listing)
 * 3 Moderate — works right away, but capped (users/installs/rate limits) until reviewed
 * 4 Hard     — mandatory review before real users; weeks; may cost money
 * 5 Gated    — access depends on a partner/vetting decision that can be refused
 */
export type DifficultyLevel = 1 | 2 | 3 | 4 | 5;

export const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  1: "Trivial",
  2: "Easy",
  3: "Moderate",
  4: "Hard",
  5: "Gated",
};

/** Difficulty depends on what you ask for, so each guide lists paths by use case. */
export interface Variant {
  name: string;
  /** Which scopes / features put you on this path. */
  when: string;
  level: DifficultyLevel;
  /** Expected wait for provider approval on this path. */
  wait: string;
  evidence: Evidence;
  sources?: string[];
}

export type Owner = "you" | "agent" | "you + agent" | "provider";

export interface Stage {
  title: string;
  owner: Owner;
  duration: string;
  steps: Claim[];
}

export interface Blocker {
  problem: string;
  fix: string;
  evidence: Evidence;
  sources?: string[];
}

export interface Source {
  title: string;
  url: string;
}

export interface Guide {
  slug: string;
  app: string;
  website: string;
  category: string;
  /** Where to register the OAuth app. */
  consoleUrl: string;
  /** Two or three sentences: the honest answer to "how hard is this?" */
  summary: string;
  /** Headline difficulty for the most common agent use case. */
  difficulty: { level: DifficultyLevel; rationale: string };
  timeline: {
    /** Your hands-on time to register and configure. */
    buildTime: string;
    /** Time waiting on the provider, for the headline path. */
    approvalWait: string;
    /** What works while you wait. Often you're not actually blocked. */
    beforeApproval: string;
  };
  variants: Variant[];
  requirements: Claim[];
  stages: Stage[];
  gotchas: Claim[];
  blockers: Blocker[];
  agentCan: string[];
  youMust: string[];
  openQuestions: string[];
  sources: Source[];
  meta: {
    origin: "curated" | "agent";
    /** ISO date the guide was last checked against sources. */
    lastChecked: string;
    /** Free-form verification notes shown at the bottom of the guide. */
    verificationNotes?: string[];
    model?: string;
    /** Google Search suggestions HTML, which must be shown with Gemini-grounded results. */
    searchSuggestionsHtml?: string;
  };
}
