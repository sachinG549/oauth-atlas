import Link from "next/link";
import { DifficultyMeter, EvidenceBar } from "@/components/badges";
import { GenerateBox } from "@/components/GenerateBox";
import { formatRange } from "@/lib/format";
import { evidenceMix } from "@/lib/guide-schema";
import { CURATED } from "@/lib/library";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const recent = await getStore()
    .recent(12)
    .catch(() => []);
  return (
    <>
      <section className="hero">
        <h1>Know what it takes to get your OAuth app approved</h1>
        <p className="lede">
          Before your agent's users can connect an app, you may need your own OAuth app, approved by the provider. Look one up to see
          how hard it is, how long it takes including review waits, what you'll need, and which steps an agent can do for you.
        </p>
        <GenerateBox examples={["Linear", "Zoom", "Notion"]} />
      </section>

      <section id="library">
        <h2>Library</h2>
        <p className="muted">Five providers across the range, from no review at all to a paid yearly security assessment.</p>
        <ul className="grid">
          {CURATED.map((g) => (
            <li key={g.slug}>
              <Link href={`/guides/${g.slug}`} className="card link-card">
                <div className="card-top">
                  <h3>{g.appName}</h3>
                  <DifficultyMeter score={g.difficulty.score} compact />
                </div>
                <p className="small">{g.summary}</p>
                <dl className="mini">
                  <dt>To production</dt>
                  <dd>{formatRange(g.time.calendarToProduction)}</dd>
                  <dt>Review wait</dt>
                  <dd>{formatRange(g.time.approvalWait)}</dd>
                </dl>
                <EvidenceBar mix={evidenceMix(g)} />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {recent.length ? (
        <section>
          <h2>Recently generated</h2>
          <ul className="plain recent">
            {recent.map((r) => (
              <li key={r.slug}>
                <Link href={`/guides/${r.slug}`}>{r.appName}</Link> <DifficultyMeter score={r.difficulty} compact />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
