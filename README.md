# OAuth Atlas

Setup and approval guides for OAuth apps, written for developers who have to get an integration through a provider's review.

Each guide answers the questions that decide how a week goes: how hard this is, how long it really takes including the approval wait, what you need before you start, which scopes trigger review, what an agent can do for you, and where you have to take over. Every claim says how sure we are of it.

There are two parts:

- **A library** of five hand-checked guides that span the range: GitHub (easy), HubSpot, Slack, Meta and Google (hardest).
- **Live generation.** Type any app and a research agent (Claude, with web search and fetch) reads the provider's own docs and writes a new guide in the same format, streaming its progress as it goes. The result gets a shareable link.

> Built with Claude. The code, the five library guides and the research agent prompt were written by Claude working for me. I reviewed the output and the method; the "What was checked" section below says exactly how far that went.

## What was checked, and what wasn't

Every claim in a guide carries one of five evidence levels:

| Level | Meaning |
| --- | --- |
| **Tested** | Someone did this by hand and saw the result. |
| **Probed** | Checked with a live request (for example, an endpoint answered the way the docs say). |
| **Sourced** | Stated on the provider's own docs, changelog or policy page, cited. |
| **Reported** | From community sources (forums, issues, blog posts), cited. |
| **Inferred** | Our reasoning from the above. Treat as a guess. |

Where the library stands today:

| Guide | Difficulty | Approval wait | Composio managed auth | Sources | Evidence |
| --- | --- | --- | --- | --- | --- |
| GitHub | 2 / 5 | none | yes | 26 | 47 sourced, 1 reported, 1 inferred |
| HubSpot | 3 / 5 | 2–8 weeks (marketplace) | yes | 22 | 45 sourced, 2 reported, 3 inferred |
| Slack | 4 / 5 | 3–16 weeks (directory) | yes | 18 | 42 sourced, 3 inferred |
| Meta | 4 / 5 | 1–4 weeks | partial | 23 | 54 sourced, 3 reported, 1 inferred |
| Google | 5 / 5 | 2–12 weeks | yes | 32 | 62 sourced, 10 reported, 1 probed, 1 inferred |

- **Nothing is marked tested.** No developer account was created and no app was submitted for review while building this. The next step to earn "tested" badges is to run the GitHub and Slack setups by hand and record what happened.
- The research sandbox blocked live requests to most provider hosts, so only one claim is "probed".
- A handful of the highest-stakes claims were re-read against the official page after the guides were written, and all held: Google's February 2027 rule that external AI agents use Workspace MCP servers or the CLI, HubSpot's 25-install cap for unlisted apps, and Slack's May 2025 rate limits for new unlisted apps.
- Generated guides are held to a stricter rule: the agent may only claim *sourced*, *reported* or *inferred*, and a claim that cites a page the agent never actually opened or saw in search results is downgraded to inferred automatically (`finalizeDraft` in `src/lib/agent/generate.ts`).

## Running it

Requires Node 22+.

```bash
npm install
cp .env.example .env.local   # then edit, see below
npm run dev                  # http://localhost:3000
```

The library works with no configuration at all. Live generation needs an Anthropic API key in `ANTHROPIC_API_KEY`; set it in `.env.local` or your host's environment settings, never in code. Without it, the generate endpoint answers with a clear "not set up" message and library apps (including aliases like Gmail or Instagram) still resolve instantly.

| Variable | Purpose |
| --- | --- |
| `ANTHROPIC_API_KEY` | Enables live generation. Values starting `sk-ant-REPLACE` count as unset. |
| `GUIDE_MODEL`, `GUIDE_EFFORT` | Model (default `claude-opus-5-5`) and effort (default `high`). |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Upstash Redis for generated guides, rate limits and locks. `UPSTASH_REDIS_REST_*` also work. |
| `GENERATE_ACCESS_CODE` | Optional code visitors must enter before a live run, so a public link can't run up the bill. |
| `GENERATE_LIMIT_PER_IP_PER_HOUR`, `GENERATE_LIMIT_PER_DAY` | Caps on live runs (defaults 5 and 100). |
| `GENERATED_GUIDE_TTL_DAYS` | How long a generated guide is reused before researching again (default 14). |

Checks:

```bash
npm run typecheck
npm run validate   # schema + lint for every library guide
npm test           # 36 tests, no network or key needed
npm run build
```

### Deploying

Designed for Vercel: import the repository, add the Upstash Redis integration (it sets the `KV_*` variables), set `ANTHROPIC_API_KEY` and ideally `GENERATE_ACCESS_CODE`, and deploy. The generate route streams for up to 300 seconds, which needs a plan that allows that duration. Without Redis on Vercel, generated guides live in memory and disappear on the next cold start.

## How it works

```
src/lib/guide-schema.ts     The guide format (zod), evidence levels, difficulty rubric, lint rules
data/guides/*.json          The five curated guides
data/guide.schema.json      JSON Schema exported from the zod schema (npm run schema)
src/lib/library.ts          Loads and validates the library at startup, matches names and aliases
src/lib/agent/prompt.ts     The research agent's instructions, with the GitHub guide as a worked example
src/lib/agent/generate.ts   The agent loop: streaming, server-side web search and fetch, validation and retries
src/lib/store.ts            Redis, file or memory storage behind one interface
src/app/api/generate        POST, streams progress as server-sent events, then stores the guide
src/app/guides/[slug]       The guide page
src/app/method              How to read a guide: rubric, time model, actors, evidence
```

**The agent loop.** One streaming request to Claude with three tools: Anthropic's server-side `web_search` and `web_fetch`, and a `submit_guide` tool whose input schema is the guide format. The loop narrates searches and fetched pages to the browser as they happen, continues paused turns, rejects a guide cut off by the output limit, and sends schema or lint problems back to the model to fix (up to three times). It uses adaptive thinking with summarized thoughts shown in the timeline, prompt caching on the fixed system prompt, and server-side model fallback if a request is declined.

**Time.** Each guide splits time into three numbers that are easy to confuse: time to a first working connection in development, hands-on human effort, and calendar time to production including any review wait.

**Who does what.** Every step is tagged *agent* (an agent can do it end to end), *agent prepares* (an agent drafts it, a human submits or approves) or *human* (needs a person: identity checks, legal agreements, demo videos, reviewer calls).

**Safety and cost.** The app name is cleaned and passed to the model only inside the user turn, wrapped in tags, never in the cached system prompt. Live runs are limited per IP and per day, de-duplicated with a lock so a second visitor asking for the same app waits for the first run instead of starting another, and optionally gated by an access code. Responses carry standard security headers.

## Limitations

- Provider policies change often. Each guide shows the date it was last checked; generated guides are re-researched after 14 days.
- Generated guides are only as good as what the agent can find and read in one run. They are labeled as generated and keep a list of what the agent couldn't confirm.
- The Composio notes say whether Composio offers managed auth for the toolkit, based on Composio's public docs; they were not checked inside a Composio account.

## License

MIT
