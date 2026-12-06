# OAuth App Guides

**How hard is it to get an OAuth app approved for this provider, and what do I do next?**

A developer building an AI agent often needs their own OAuth app with each provider their users connect to (Gmail, Slack, HubSpot…). This app gives them a shareable guide per provider that answers, in the first screen:

- **How hard is it?** Difficulty from 1 to 5, with the reason, broken down **by use case**, because scopes decide everything (sending Gmail ≠ reading Gmail).
- **How long?** Your hands-on time vs. time waiting on the provider.
- **Am I blocked meanwhile?** What works before approval (test users, install caps, rate limits).
- **What's next, and who does it?** Ordered steps marked *you*, *agent* or *provider*, plus gotchas and fixes for common blockers.
- **How do we know?** Every claim is labelled ✅ tested, 📄 sourced (with links) or ❓ uncertain.

For apps outside the library, an **AI research agent generates a guide live** (about 1–3 minutes), streaming its searches and the pages it reads.

**Live:** https://oauth-app-guides-six.vercel.app

## Demo

- **Library:** GitHub (Trivial), Notion (Easy), Slack (Easy, or Moderate if you read history), HubSpot (Moderate), Gmail (Hard), LinkedIn (Gated). They were chosen to cover different kinds of difficulty, not to be the biggest apps.
- **Live generation:** type any app on the home page (e.g. Zoom, Salesforce, Dropbox).
- **Sharing:** every guide has a share link, *Copy as Markdown* (for Slack, Jira or a PR) and *Print / PDF*.

## Run locally

```bash
npm install
cp .env.example .env.local      # add GEMINI_API_KEY (free) or ANTHROPIC_API_KEY for live generation
npm run dev                      # http://localhost:3000
```

To work on the UI without an API key, set `AGENT_MOCK=1`; the agent then replays a scripted run.

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | One of these two, for live generation | **Free option.** Gemini API free tier (key from aistudio.google.com). Uses Google Search grounding where the model and tier include it; on new free keys (Gemini 3.x, no free search) it reads the provider's official docs pages directly instead. See VERIFICATION.md §5. |
| `ANTHROPIC_API_KEY` | One of these two, for live generation | Paid option. Claude with server-side web search and web fetch; reads pages more thoroughly. Used first if both keys are set. |
| `AGENT_PROVIDER` | No | Force `gemini` or `anthropic` |
| `GEMINI_MODEL` / `ANTHROPIC_MODEL` | No | Defaults: `gemini-2.5-flash` / `claude-sonnet-5-5` |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | No | Upstash Redis (Vercel Marketplace) for short `/g/<id>` share links and caching. Without them, the guide is compressed into the share link itself. |

**Deploy on Vercel:** import the repo, add `GEMINI_API_KEY` (or `ANTHROPIC_API_KEY`), deploy. The generate route sets `maxDuration = 300`.

## How it works

```
data/guides/*.json      curated guides (one schema: lib/types.ts)
app/page.tsx            library + lookup (known apps → guide, others → live agent)
app/guides/[slug]       curated guide pages (static)
app/api/generate        SSE endpoint running the agent
lib/agent.ts            Claude + web_search + web_fetch → must call submit_guide (JSON schema)
lib/gemini.ts           free alternative: Gemini + Google Search grounding → notes → JSON-schema guide
lib/evidence.ts         code-enforced evidence rules for agent output
app/g, app/g/[id]       shareable generated guides (in the URL hash, or Redis)
scripts/lint-guides.mjs checks every 📄 claim in curated guides has a source
```

**Two interchangeable agents.** The free **Gemini** agent tries models in order (skipping any the key can't use) and picks the best research mode allowed: *search* (Grounding with Google Search + URL context), *read* (the model names the official doc URLs it expects and URL context reads them; only pages that load count as sources), or *memory* (no web access; every claim is marked uncertain). It then formats the notes into the guide schema with JSON output. Gemini 2.5 can't combine search with a response schema, hence the split. Grounding returns Google redirect links, which are resolved to the real pages, and each grounded sentence is tagged with its source number before formatting. Google's search suggestions are shown on the guide, as grounding requires. The **Claude** agent is described below.

**Claude agent design.** A single Claude conversation with Anthropic's server-side `web_search` (≤8) and `web_fetch` (≤5) tools and one client tool, `submit_guide`, whose input schema is the guide format. The prompt tells it what developers need answered, where to look (official docs and changelogs first, community posts only for real-world timelines), and the difficulty scale. If it stops without submitting, or nears the time limit, the next turn forces `submit_guide`.

**Evidence rules are enforced in code, not left to the model:** agent guides can't claim ✅. A 📄 claim without a URL becomes ❓. Any cited URL the agent never actually saw in results or fetched pages is removed and the claim downgraded. See [VERIFICATION.md](VERIFICATION.md).

## Key decisions

1. **Difficulty by use case, not by app.** The most useful finding from the research: Gmail is a ~10-day review for sending but weeks plus a paid annual audit for reading; Slack is instant unless your agent reads history. Every guide has a "Paths by use case" table.
2. **"What works before approval" gets its own field.** Developers' real question is whether they're blocked. Usually they aren't (test users, install caps), and saying so changes their plan.
3. **Evidence labels on every claim, plus a verification log.** Provider rules change constantly; readers need to see what's tested, what's documented and what's a guess. Conflicts are shown, not resolved silently.
4. **Agent vs. you.** Each guide splits what an agent can do (fill forms, draft justifications, check settings) from what only a human can do (sign in, accept terms, pay, record demo videos, chase admins).
5. **One schema for curated and generated guides**, so the live agent's output is as usable as the library and can be promoted into it after review.
6. **Shareable without accounts.** Links work with no database (compressed into the URL), plus Markdown export.

## Limitations

- Only GitHub was tested in a real console. The other guides are 📄 or ❓ (see VERIFICATION.md).
- Review timelines are mostly unpublished or best-case. Guides say "unpublished" instead of guessing.
- Agent guides reflect public docs at generation time and aren't human-reviewed. A bad or thin search can produce a thin guide; the evidence summary makes that visible.
- Six curated guides, not 100. Scaling plan: regenerate on a schedule, diff against the previous version and changelogs, and send changes to a human review queue before they update the library.
- No credentials are stored or handled; the app never touches anyone's OAuth secrets.
