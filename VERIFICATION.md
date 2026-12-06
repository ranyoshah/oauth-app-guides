# Verification log

What we checked, how, what we corrected, and what we couldn't verify. Checked on **2026-12-06**.

## How claims are labelled

| Label | Meaning |
|---|---|
| ✅ tested | We did this step in the provider's console and saw the result. |
| 📄 sourced | Stated by a linked source, official docs wherever possible. |
| ❓ uncertain | Inferred, community-reported only, or sources conflict. A note says which. |

`node scripts/lint-guides.mjs` enforces the basics on curated guides: every 📄 claim has at least one https source.

## 1. Console test: GitHub (✅)

Done in a personal GitHub account with Claude in Chrome. We created an app called "OAuth Guide Test - delete me".

| Step | Result |
|---|---|
| Open Settings → Developer settings → OAuth Apps → New OAuth app | Form appeared as expected |
| Required fields | Application name, Homepage URL; description optional |
| Redirect field | **"Redirect URIs", up to 10, with "Add redirect URI"** and an "Allow wildcard matching" checkbox (off by default) |
| Token expiry | **"Expire user access tokens" is checked by default** (issues refresh tokens) |
| Register application | App created instantly; **no review**; Client ID shown immediately; secret via "Generate a new client secret" |
| Open the authorize URL | Working consent screen immediately. It shows **trust signals**: "Not owned or operated by GitHub", "Created less than a day ago", "Fewer than 10 GitHub users" ([screenshot](docs/evidence/github-consent-screen.png)) |

We did **not** click Authorize or generate a client secret; neither was needed to confirm the flow.

**Corrections made from this test**
- Docs and our first draft said "Authorization callback URL". The console now says "Redirect URIs" and supports up to 10.
- Added the wildcard-matching risk and the default-on token expiry as gotchas.
- Added a new gotcha the docs don't mention: new apps show low-trust signals on the consent screen.

**Not tested:** GitHub Apps, organization OAuth access restrictions, Marketplace listing.

**Other consoles:** we didn't test Slack, Notion, HubSpot, Google or LinkedIn, because that would mean creating apps in accounts we weren't authorised to use. Those guides are 📄 and ❓ only.

## 2. Source checks: what research changed

Each guide was built from primary docs read during research. These are the places where reading the source changed the guide versus our starting assumptions:

| App | What we assumed at first | What the sources say | Result |
|---|---|---|---|
| Slack | Distribution is easy, so Slack is "Easy" | Since May 29, 2025, non-Marketplace apps get `conversations.history` / `.replies` at 1 req/min, 15 objects | Added a separate **"reads message history"** path at a higher difficulty |
| Slack | Marketplace needs 10 installs | The review guide says 10; a July 2025 changelog says it was cut to 5 from Aug 11, 2025 | Marked ❓ **conflict**, listed in open questions |
| Notion | Public integrations need company name, website, privacy policy, terms and support email | The current docs list only name, OAuth, redirect URIs, "Installable in" and capabilities. Marketplace listing details are separate | Removed those requirements; added that **installation scope can't be changed** |
| Notion | Portal at notion.so/my-integrations | Docs now say "connections" and point to app.notion.com/developers | Updated; old-URL claim marked ❓ |
| Gmail | The CASA Tier 2 self-scan is free | A Google email quoted in a 2024 community thread says self-scan was removed; community reports $540–$720/yr | ❓ with a "community-reported" note |
| Gmail | `gmail.metadata` is a lighter scope | Gmail's scope table lists it as **restricted** | 📄 corrected |
| HubSpot | Public apps are unlimited until listed | Apps on platform 2025.2 are **capped at 25 installs** until listed (from Sept 22, 2025) | Difficulty raised to Moderate |
| HubSpot | — | AI connectors must use HubSpot's MCP server to be listed | Added an "AI connector" path (Gated) |
| LinkedIn | Refresh tokens available | Programmatic refresh tokens are for approved partners only; access tokens last 60 days | 📄 gotcha + blocker |

## 3. Live agent: how its output is checked

Agent guides are checked in code (`lib/evidence.ts`), not by trusting the model:

1. They can never be ✅: the agent only reads sources, it doesn't attempt setup.
2. A 📄 claim with no URL is downgraded to ❓.
3. A URL the agent never saw in its search results or fetched pages is removed, and the claim is downgraded. The mock run in `lib/mock.ts` cites an invented URL on purpose. It's stripped, and the UI reports "1 unseen URL removed".

Every generated guide is labelled "AI-generated · not human-reviewed" and shows the research trace (searches and pages read).

## 4. What we could not verify

- **Review durations** for Notion's Marketplace, HubSpot's Marketplace and LinkedIn's vetted products are unpublished. The guides say "unpublished" rather than guessing.
- **Google's estimates** (up to ~10 days for sensitive scopes, ~6 weeks for restricted) are best-case published figures, not measured.
- **CASA price and tier** depend on the app; prices come only from community reports.
- **Slack's Marketplace minimum** (5 vs 10): sources conflict.
- **HubSpot's credentials UI** on the 2025.2 platform: the CLI flow is documented, but we didn't check where the client secret appears.
- **The Claude agent against the real API**: built to Anthropic's documented tool formats and tested end to end in mock mode only (no Anthropic key was used).

## 5. Live agent: real run on the deployed site (free Gemini key)

On 2026-12-06 we generated a Zoom guide on the live site with a new free-tier Gemini key:

| Observation | What we changed |
|---|---|
| `gemini-2.5-flash` returned "no longer available to new users" | The agent now tries a chain of models and skips ones a key can't use |
| Google's pricing page lists free Google Search grounding only for Gemini 2.5 models; Gemini 3.x has none on the free tier | Added a **read mode**: the model names the official doc URLs it expects, URL context reads them, and only pages that actually load count as sources |
| The run used `gemini-3.5-flash-lite` in read mode: 4 official Zoom pages read, guide in 18 s, 17 📄 / 1 ❓ claims | The one ❓ was a claim citing a page that returned access restrictions, so the evidence check worked as intended |
| The model titled the guide "Zoom OAuth App" | The app name is now normalised |

**Limitation this exposes:** with a new free key there's no live web search, so guides are only as current as the official pages the model knows to look for. With an Anthropic key (or a Gemini key that has grounding) the agent searches the web.

## 6. Spot-check of 10 live agent guides (free Gemini key)

On 2026-12-06 we generated guides for 10 apps outside the library on the live site, then compared each against what we already knew about the provider. All ran on `gemini-3.5-flash-lite` in read mode (official docs pages only, no web search), in 8–17 seconds each.

| App | Rating | Pages loaded | 📄 / ❓ | Our assessment |
|---|---|---|---|---|
| Salesforce | 3 Moderate | 6 | 13 / 2 | Solid: internal/sandbox vs AppExchange security review |
| QuickBooks | 4 Hard | 7 | 13 / 0 | Solid: sandbox first, production keys need review |
| Microsoft Outlook | 3 Moderate | 6 | 18 / 0 | Solid: single-tenant vs multi-tenant, admin consent |
| Instagram | 3 Moderate | 6 | 16 / 0 | Facts right (Meta App Review, Business Verification), but we'd rate it **Hard**: real users need App Review |
| Reddit | 4 Hard | 3 | 8 / 0 | Direction right (approval required); thin |
| Discord | 3 Moderate | 8 | 14 / 0 | Plausible; **check** the "10,000 users" review threshold against Discord's bot-verification rules |
| Spotify | 3 Moderate | 7 | 19 / 0 | Structure right (Development vs Extended Quota mode), but likely **misses** Spotify's 2025 tightening of Extended Quota eligibility |
| Dropbox | 3 Moderate | 2 | 17 / 0 | Likely **misses** the user cap on apps in development status |
| Shopify | 3 Moderate | 3 | 3 / 10 | **Weak**: most claims uncertain; the guide's own evidence line shows it |
| Jira | 3 Moderate | 2 | 9 / 3 | **Weak**: hands-on time, wait and "while you wait" all unknown |

**What this shows:** the evidence labels track quality. The weak guides (Shopify, Jira) are visibly weak. The main failure mode is *omission*: without web search, the agent misses rules that live outside the pages it guessed (Dropbox, Spotify). The difficulty rating also sometimes runs soft (Instagram). Fixes: a key with search (Claude or paid Gemini), a second "what changed recently?" pass, and human review before a guide joins the library.

Items marked "likely misses" or "check" come from our own background knowledge and weren't re-verified in this pass.
