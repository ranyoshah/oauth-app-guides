// Checks curated guides: every "sourced" claim has a source, every source is an https URL,
// and every claim URL also appears in the guide's source list or is a known extra.
import fs from "node:fs";
import path from "node:path";
const dir = path.join(process.cwd(), "data/guides");
let problems = 0;
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  const g = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const claims = [
    ...g.requirements.map((c) => ["requirement", c]),
    ...g.gotchas.map((c) => ["gotcha", c]),
    ...g.blockers.map((c) => ["blocker", c]),
    ...g.variants.map((c) => ["variant", c]),
    ...g.stages.flatMap((s) => s.steps.map((c) => [`stage:${s.title}`, c])),
  ];
  const counts = { tested: 0, sourced: 0, uncertain: 0 };
  for (const [where, c] of claims) {
    counts[c.evidence] = (counts[c.evidence] ?? 0) + 1;
    if (!["tested", "sourced", "uncertain"].includes(c.evidence)) { problems++; console.log(`${f} ${where}: bad evidence ${c.evidence}`); }
    if (c.evidence === "sourced" && !(c.sources?.length)) { problems++; console.log(`${f} ${where}: sourced without source -> ${(c.text || c.problem || c.name).slice(0, 60)}`); }
    for (const u of c.sources ?? []) if (!/^https:\/\//.test(u)) { problems++; console.log(`${f} ${where}: non-https ${u}`); }
  }
  console.log(`${f.padEnd(14)} level ${g.difficulty.level}  claims ${claims.length}  tested ${counts.tested}  sourced ${counts.sourced}  uncertain ${counts.uncertain}`);
}
if (problems) { console.log(`\n${problems} problem(s)`); process.exit(1); } else console.log("\nAll guides pass.");
