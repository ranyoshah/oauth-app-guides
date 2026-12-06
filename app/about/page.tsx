import { DIFFICULTY_LABELS, type DifficultyLevel } from "@/lib/types";
import { DifficultyMeter } from "@/components/GuideView";

export const metadata = { title: "How it works · OAuth App Guides" };

const RUBRIC: Record<DifficultyLevel, string> = {
  1: "Self-serve, no review, done in minutes.",
  2: "Self-serve; review only for optional extras such as a marketplace listing.",
  3: "Works right away, but capped (users, installs or rate limits) until reviewed.",
  4: "Mandatory review before real users can connect; weeks; may cost money.",
  5: "Access depends on a partner or vetting decision that can be refused.",
};

export default function About() {
  return (
    <article className="prose">
      <h1>How it works</h1>

      <h2>The problem</h2>
      <p>
        When an AI agent acts in Gmail, Slack or HubSpot on a user&rsquo;s behalf, the user connects their account through an
        <b> OAuth app</b>: the registered identity on the &ldquo;Allow X to access your data?&rdquo; screen. Integration platforms
        often provide a shared, managed OAuth app, but developers need their <b>own</b> when they want their brand on the
        consent screen, custom scopes, their own rate-limit quota, or when no managed app exists. Then they face the
        provider&rsquo;s setup and review process alone, and can&rsquo;t tell whether it takes an hour or a quarter.
      </p>

      <h2>What every guide answers first</h2>
      <ol>
        <li><b>How hard is it?</b> A 1–5 difficulty with the reason.</li>
        <li><b>How long?</b> Your hands-on time and the time waiting on the provider, kept separate.</li>
        <li><b>Am I blocked meanwhile?</b> What works before approval (test users, install caps, dev mode).</li>
        <li><b>Which path am I on?</b> Difficulty by use case, because scopes decide everything.</li>
        <li><b>What do I do next, and who does it?</b> Steps with an owner: you, an agent, or the provider.</li>
      </ol>

      <h2 id="difficulty">Difficulty scale</h2>
      <table className="variants">
        <tbody>
          {([1, 2, 3, 4, 5] as DifficultyLevel[]).map((l) => (
            <tr key={l}>
              <td><DifficultyMeter level={l} /></td>
              <td><b>{DIFFICULTY_LABELS[l]}</b></td>
              <td>{RUBRIC[l]}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 id="evidence">Evidence labels</h2>
      <ul>
        <li><b>✅ Tested</b>: we did this step in the provider&rsquo;s console and saw the result ourselves.</li>
        <li><b>📄 Sourced</b>: stated by the linked source(s), official docs wherever possible.</li>
        <li><b>❓ Uncertain</b>: inferred, community-reported only, or the sources conflict. The note says which.</li>
      </ul>
      <p>
        Example: Slack&rsquo;s Marketplace review guide says apps need 10 active workspace installs before submitting, while a
        July 2025 changelog entry announced a cut to 5. The guide flags the conflict instead of picking one.
      </p>

      <h2>The live agent</h2>
      <p>
        For apps outside the library, an agent researches the provider in real time: developer docs, review requirements,
        rate limits for unreviewed apps, and changelogs. It runs on either <b>Gemini 2.5 Flash</b> with Grounding with
        Google Search (free tier) or <b>Claude</b> with Anthropic&rsquo;s web search and web fetch tools. Either way, its output
        must match the same strict guide schema, so it renders exactly like curated guides. Then code, not the model,
        enforces the evidence rules:
      </p>
      <ul>
        <li>Agent guides can never claim &ldquo;tested&rdquo;; the agent only read sources.</li>
        <li>A &ldquo;sourced&rdquo; claim with no URL is downgraded to ❓.</li>
        <li>Any cited URL that didn&rsquo;t appear in the agent&rsquo;s search results or fetched pages is removed, and the claim is downgraded. This stops invented links. (Gemini&rsquo;s grounding links are Google redirects; they&rsquo;re resolved to the real page first.)</li>
      </ul>
      <p>Generated guides are labelled &ldquo;AI-generated, not human-reviewed&rdquo; and show the research trace.</p>

      <h2>Limitations</h2>
      <ul>
        <li>Provider rules change. Every guide shows when it was last checked.</li>
        <li>Review timelines are usually unpublished or best-case; we say so rather than guess.</li>
        <li>Agent-generated guides are only as good as what&rsquo;s publicly documented, and haven&rsquo;t been tested in a console.</li>
        <li>Console testing covered only free, self-serve steps; no paid accounts or real approvals.</li>
      </ul>
    </article>
  );
}
