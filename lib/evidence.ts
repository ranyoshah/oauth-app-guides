import type { Blocker, Claim, Guide, Variant } from "./types";

/**
 * Evidence rules, applied in code rather than left to the model's judgment.
 *
 * Agent-generated guides:
 *  1. Can never be "tested": the agent only read sources, it didn't attempt setup.
 *  2. A "sourced" claim needs at least one source URL, or it's downgraded to "uncertain".
 *  3. A source URL the agent never actually saw (in search results or fetched pages)
 *     is removed and the claim is downgraded. This stops invented links.
 */
export interface EvidenceReport {
  downgradedNoSource: number;
  downgradedUnseenSource: number;
  removedUnseenUrls: string[];
  testedClaimsCorrected: number;
}

function sameUrl(a: string, b: string): boolean {
  const norm = (u: string) =>
    u
      .trim()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/[#?].*$/, "")
      .replace(/\/$/, "")
      .toLowerCase();
  return norm(a) === norm(b);
}

export function enforceEvidence(guide: Guide, seenUrls: string[]): { guide: Guide; report: EvidenceReport } {
  const report: EvidenceReport = {
    downgradedNoSource: 0,
    downgradedUnseenSource: 0,
    removedUnseenUrls: [],
    testedClaimsCorrected: 0,
  };
  const seen = (u: string) => seenUrls.some((s) => sameUrl(s, u));

  const fix = <T extends Claim | Variant | Blocker>(c: T): T => {
    if (c.evidence === "tested") {
      c.evidence = "sourced";
      report.testedClaimsCorrected++;
    }
    const before = c.sources ?? [];
    const kept = before.filter((u) => {
      if (seen(u)) return true;
      report.removedUnseenUrls.push(u);
      return false;
    });
    if (kept.length !== before.length) c.sources = kept;
    if (c.evidence === "sourced" && kept.length === 0) {
      c.evidence = "uncertain";
      if (before.length > 0) report.downgradedUnseenSource++;
      else report.downgradedNoSource++;
      const note = before.length > 0 ? "Cited source wasn't actually opened by the agent." : "No source given.";
      if ("text" in c) c.note = [c.note, note].filter(Boolean).join(" ");
    }
    return c;
  };

  guide.requirements = (guide.requirements ?? []).map(fix);
  guide.gotchas = (guide.gotchas ?? []).map(fix);
  guide.blockers = (guide.blockers ?? []).map(fix);
  guide.variants = (guide.variants ?? []).map(fix);
  guide.stages = (guide.stages ?? []).map((s) => ({ ...s, steps: (s.steps ?? []).map(fix) }));
  guide.sources = (guide.sources ?? []).filter((s) => {
    if (seen(s.url)) return true;
    report.removedUnseenUrls.push(s.url);
    return false;
  });
  report.removedUnseenUrls = Array.from(new Set(report.removedUnseenUrls));
  return { guide, report };
}

/** Counts used for the evidence summary bar at the top of every guide. */
export function evidenceCounts(g: Guide) {
  const all: { evidence: string }[] = [
    ...g.requirements,
    ...g.gotchas,
    ...g.blockers,
    ...g.variants,
    ...g.stages.flatMap((s) => s.steps),
  ];
  return {
    tested: all.filter((c) => c.evidence === "tested").length,
    sourced: all.filter((c) => c.evidence === "sourced").length,
    uncertain: all.filter((c) => c.evidence === "uncertain").length,
    total: all.length,
  };
}

/** Fills missing arrays/fields so a partially-formed agent result still renders. */
export function coerceGuide(raw: unknown, fallbackApp: string): Guide {
  const g = (raw ?? {}) as Partial<Guide>;
  const lvl = Number(g.difficulty?.level);
  return {
    slug: g.slug || fallbackApp.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    app: g.app || fallbackApp,
    website: g.website || "",
    category: g.category || "Other",
    consoleUrl: g.consoleUrl || "",
    summary: g.summary || "",
    difficulty: {
      level: (lvl >= 1 && lvl <= 5 ? lvl : 3) as Guide["difficulty"]["level"],
      rationale: g.difficulty?.rationale || "",
    },
    timeline: {
      buildTime: g.timeline?.buildTime || "Unknown",
      approvalWait: g.timeline?.approvalWait || "Unknown",
      beforeApproval: g.timeline?.beforeApproval || "Unknown",
    },
    variants: g.variants ?? [],
    requirements: g.requirements ?? [],
    stages: g.stages ?? [],
    gotchas: g.gotchas ?? [],
    blockers: g.blockers ?? [],
    agentCan: g.agentCan ?? [],
    youMust: g.youMust ?? [],
    openQuestions: g.openQuestions ?? [],
    sources: g.sources ?? [],
    meta: {
      origin: "agent",
      lastChecked: new Date().toISOString().slice(0, 10),
      verificationNotes: g.meta?.verificationNotes ?? [],
    },
  };
}
