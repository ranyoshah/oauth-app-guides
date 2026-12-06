import { DIFFICULTY_LABELS, type Claim, type Guide } from "./types";

const BADGE: Record<string, string> = { tested: "✅ tested", sourced: "📄 sourced", uncertain: "❓ uncertain" };

function claimLine(c: Claim): string {
  const src = (c.sources ?? []).map((u, i) => `[${i + 1}](${u})`).join(" ");
  return `- ${c.text} _(${BADGE[c.evidence]}${src ? " " + src : ""})_${c.note ? ` · ${c.note}` : ""}`;
}

/** Plain-Markdown export so a guide can be pasted into Slack, Notion, Jira or a PR. */
export function guideToMarkdown(g: Guide, link?: string): string {
  const L: string[] = [];
  L.push(`# ${g.app}: OAuth app setup & approval`);
  L.push("");
  L.push(`**Difficulty:** ${g.difficulty.level}/5 ${DIFFICULTY_LABELS[g.difficulty.level]} · **Build:** ${g.timeline.buildTime} · **Approval wait:** ${g.timeline.approvalWait}`);
  L.push("");
  L.push(g.summary);
  L.push("");
  L.push(`**While you wait:** ${g.timeline.beforeApproval}`);
  if (g.consoleUrl) L.push(`**Register at:** ${g.consoleUrl}`);
  L.push("");
  L.push("## Paths by use case");
  L.push("| Path | When | Difficulty | Wait |");
  L.push("|---|---|---|---|");
  for (const v of g.variants) L.push(`| ${v.name} | ${v.when} | ${v.level} ${DIFFICULTY_LABELS[v.level]} | ${v.wait} |`);
  L.push("");
  L.push("## What you need");
  g.requirements.forEach((c) => L.push(claimLine(c)));
  L.push("");
  L.push("## Steps");
  g.stages.forEach((s, i) => {
    L.push(`### ${i + 1}. ${s.title} (${s.owner}, ${s.duration})`);
    s.steps.forEach((c) => L.push(claimLine(c)));
    L.push("");
  });
  L.push("## Gotchas");
  g.gotchas.forEach((c) => L.push(claimLine(c)));
  L.push("");
  L.push("## If you get stuck");
  g.blockers.forEach((b) => L.push(`- **${b.problem}** ${b.fix}`));
  L.push("");
  L.push("## Agent vs you");
  L.push(`**An agent can:** ${g.agentCan.join("; ")}`);
  L.push(`**You must:** ${g.youMust.join("; ")}`);
  if (g.openQuestions.length) {
    L.push("");
    L.push("## Still uncertain");
    g.openQuestions.forEach((q) => L.push(`- ${q}`));
  }
  L.push("");
  L.push("## Sources");
  g.sources.forEach((s) => L.push(`- [${s.title}](${s.url})`));
  L.push("");
  L.push(`_Last checked ${g.meta.lastChecked} · ${g.meta.origin === "agent" ? "AI-generated, not human-reviewed" : "curated"}${link ? ` · ${link}` : ""}_`);
  return L.join("\n");
}
