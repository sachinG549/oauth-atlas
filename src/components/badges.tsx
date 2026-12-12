import {
  ACTOR_INFO,
  DIFFICULTY_RUBRIC,
  EVIDENCE_LEVEL_INFO,
  EVIDENCE_LEVELS,
  type Actor,
  type Basis,
  type EvidenceLevel,
} from "@/lib/guide-schema";

export function EvidenceBadge({ basis }: { basis: Basis }) {
  const info = EVIDENCE_LEVEL_INFO[basis.level];
  return (
    <span className="evidence">
      <span className={`badge ev-${basis.level}`} title={`${info.label}: ${info.meaning}${basis.note ? `\n\n${basis.note}` : ""}`}>
        {info.label}
      </span>
      {basis.sourceIds.map((id) => (
        <a key={id} className="cite" href={`#src-${id}`} aria-label={`Source ${id}`}>
          {id}
        </a>
      ))}
      {basis.note ? (
        <details className="ev-note">
          <summary>note</summary>
          <span>{basis.note}</span>
        </details>
      ) : null}
    </span>
  );
}

export function ActorTag({ actor }: { actor: Actor }) {
  const info = ACTOR_INFO[actor];
  return (
    <span className={`badge actor-${actor}`} title={info.meaning}>
      {info.label}
    </span>
  );
}

export function DifficultyMeter({ score, compact = false }: { score: number; compact?: boolean }) {
  const r = DIFFICULTY_RUBRIC[score as 1 | 2 | 3 | 4 | 5];
  return (
    <span className={`difficulty d${score}${compact ? " compact" : ""}`} title={r?.meaning}>
      <span className="pips" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={i <= score ? "pip on" : "pip"} />
        ))}
      </span>
      <span className="difficulty-label">
        {score}/5 {r?.label}
      </span>
    </span>
  );
}

export function EvidenceBar({ mix }: { mix: Record<EvidenceLevel, number> }) {
  const total = Object.values(mix).reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="evbar-wrap">
      <div className="evbar" role="img" aria-label={EVIDENCE_LEVELS.map((l) => `${mix[l]} ${l}`).join(", ")}>
        {EVIDENCE_LEVELS.filter((l) => mix[l] > 0).map((l) => (
          <span key={l} className={`seg ev-${l}`} style={{ width: `${(mix[l] / total) * 100}%` }} />
        ))}
      </div>
      <ul className="evbar-legend">
        {EVIDENCE_LEVELS.filter((l) => mix[l] > 0).map((l) => (
          <li key={l}>
            <span className={`dot ev-${l}`} /> {mix[l]} {EVIDENCE_LEVEL_INFO[l].label.toLowerCase()}
          </li>
        ))}
      </ul>
    </div>
  );
}
