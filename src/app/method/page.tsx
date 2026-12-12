import type { Metadata } from "next";
import { ACTOR_INFO, DIFFICULTY_RUBRIC, EVIDENCE_LEVEL_INFO, EVIDENCE_LEVELS, ACTORS } from "@/lib/guide-schema";
import { ActorTag, DifficultyMeter } from "@/components/badges";

export const metadata: Metadata = { title: "How it works" };

export default function MethodPage() {
  return (
    <article className="prose">
      <h1>How the guides work</h1>
      <p className="lede">
        Every guide answers the same four questions: how hard it is, how long it takes including review waits, what could affect your
        setup, and which steps an agent can do for you. Every claim says how we know it.
      </p>

      <h2>The words</h2>
      <p>
        A <strong>provider OAuth app</strong> is what you register with a provider such as Google or Slack: a client ID, a secret,
        redirect URLs and the scopes you ask for. Your <strong>integration</strong> uses that app, and each{" "}
        <strong>user connection</strong> is one of your users approving it. Composio offers managed apps for many providers, so you
        can start without registering anything. You need your own app when you want your name on the consent screen, scopes the
        managed app doesn't request, your own rate limits, or when there is no managed app.
      </p>

      <h2>Difficulty</h2>
      <p>One score from 1 to 5, using the same rubric for every provider so scores compare.</p>
      <ul className="plain rubric">
        {([1, 2, 3, 4, 5] as const).map((s) => (
          <li key={s}>
            <DifficultyMeter score={s} compact /> {DIFFICULTY_RUBRIC[s].meaning}
          </li>
        ))}
      </ul>

      <h2>Time</h2>
      <p>
        Four numbers, because "how long" means different things: time to connect your own account, your hands-on work, the review
        wait, and the calendar time to production. Each is a range with a confidence level, because review times are rarely
        published and vary a lot.
      </p>

      <h2>Who does each step</h2>
      <ul className="plain">
        {ACTORS.map((a) => (
          <li key={a}>
            <ActorTag actor={a} /> {ACTOR_INFO[a].meaning}
          </li>
        ))}
      </ul>

      <h2>Evidence</h2>
      <ul className="plain">
        {EVIDENCE_LEVELS.map((l) => (
          <li key={l}>
            <span className={`badge ev-${l}`}>{EVIDENCE_LEVEL_INFO[l].label}</span> {EVIDENCE_LEVEL_INFO[l].meaning}
          </li>
        ))}
      </ul>
      <p>
        No guide is marked <em>tested</em> yet: nobody has run these setups end to end with real provider accounts for this project.
        That is the next step, and the format is ready for it.
      </p>

      <h2>Live guides</h2>
      <p>
        When you look up an app that isn't in the library, an agent (Claude) researches it with web search and page reading, using
        the library guides as examples of the format. It must submit the guide in a fixed schema. The server then checks it before
        saving:
      </p>
      <ul>
        <li>The guide must pass the schema and cross-checks (every cited source exists, ranges make sense), or it goes back to the agent with the problems listed.</li>
        <li>The agent can't run setups, so any claim it marks tested or probed is downgraded.</li>
        <li>A claim that cites only pages the agent never opened or saw in search results during that run is downgraded to inferred.</li>
      </ul>
      <p>Each guide gets its own link. Generated guides are reused for two weeks and can be researched again on demand.</p>
    </article>
  );
}
