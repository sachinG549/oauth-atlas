import { z } from "zod";

/**
 * The guide format. Every claim a developer might act on carries a `basis`
 * that says how we know it, so a reader can tell tested facts from sourced
 * ones and from guesses.
 */

export const EVIDENCE_LEVELS = ["tested", "probed", "sourced", "reported", "inferred"] as const;
export const EvidenceLevel = z.enum(EVIDENCE_LEVELS);
export type EvidenceLevel = z.infer<typeof EvidenceLevel>;

export const EVIDENCE_LEVEL_INFO: Record<EvidenceLevel, { label: string; meaning: string }> = {
  tested: { label: "Tested", meaning: "We did this step ourselves, end to end, and saw the result." },
  probed: {
    label: "Probed",
    meaning: "We checked it live without an account, for example by calling a public endpoint or loading the portal.",
  },
  sourced: { label: "Sourced", meaning: "The provider's own documentation or policy says so." },
  reported: {
    label: "Reported",
    meaning: "Third parties (forums, blog posts, other developers) report it. Not confirmed by the provider.",
  },
  inferred: { label: "Inferred", meaning: "Our best judgement from the other evidence. Treat as uncertain." },
};

export const ACTORS = ["agent", "agent_prepares", "human"] as const;
export const Actor = z.enum(ACTORS);
export type Actor = z.infer<typeof Actor>;

export const ACTOR_INFO: Record<Actor, { label: string; meaning: string }> = {
  agent: { label: "Agent can do", meaning: "An agent with a browser or API access can complete this step for you." },
  agent_prepares: {
    label: "Agent prepares, you submit",
    meaning: "An agent can draft or fill this in, but you review and press submit.",
  },
  human: {
    label: "You must do",
    meaning: "Needs your identity, legal authority, payment, two-factor sign-in or acceptance of terms.",
  },
};

export const DIFFICULTY_RUBRIC: Record<1 | 2 | 3 | 4 | 5, { label: string; meaning: string }> = {
  1: { label: "Instant", meaning: "Self-serve. Create the app and any user can connect right away. No review." },
  2: {
    label: "Easy",
    meaning: "Self-serve and usable by anyone right away. Review only applies to optional extras such as a public listing.",
  },
  3: {
    label: "Moderate",
    meaning: "Works for you and test users at once, but production use needs a light review or approval that takes days.",
  },
  4: {
    label: "Hard",
    meaning: "Formal app review with written justifications, screencasts or business checks. Expect weeks.",
  },
  5: {
    label: "Very hard",
    meaning: "Heavy verification such as a paid third-party security assessment, a legal entity, yearly re-checks or partner-only access. Weeks to months, and approval is not guaranteed.",
  },
};

export const SourceRef = z.object({
  id: z.string().min(1).describe("Short id, unique within the guide, e.g. 's1'"),
  url: z.string().url(),
  title: z.string().min(1),
  publisher: z.string().describe("Who wrote it, e.g. 'Google (official)' or 'Stack Overflow'"),
});
export type SourceRef = z.infer<typeof SourceRef>;

export const Basis = z.object({
  level: EvidenceLevel,
  sourceIds: z.array(z.string()).describe("Ids from `sources`. Required for sourced and reported."),
  note: z.string().optional().describe("Optional caveat, e.g. what exactly was tested"),
});
export type Basis = z.infer<typeof Basis>;

export const DurationRange = z.object({
  min: z.number().nonnegative(),
  max: z.number().nonnegative(),
  unit: z.enum(["minutes", "hours", "days", "weeks", "months"]),
});
export type DurationRange = z.infer<typeof DurationRange>;

export const Confidence = z.enum(["high", "medium", "low"]);

export const Step = z.object({
  title: z.string().min(1),
  detail: z.string().min(1),
  actor: Actor,
  url: z.string().url().optional().describe("Where to do it, if there is a stable page"),
  basis: Basis,
});
export type Step = z.infer<typeof Step>;

export const Stage = z.object({
  name: z.string().min(1),
  goal: z.string().min(1).describe("What you have when this stage is done"),
  steps: z.array(Step).min(1),
});
export type Stage = z.infer<typeof Stage>;

export const Requirement = z.object({
  item: z.string().min(1),
  appliesWhen: z.enum(["always", "production", "public_listing", "sensitive_scopes", "conditional"]),
  detail: z.string().min(1),
  basis: Basis,
});
export type Requirement = z.infer<typeof Requirement>;

export const ScopeNote = z.object({
  scope: z.string().min(1),
  tier: z.enum(["basic", "sensitive", "restricted", "special"]),
  triggersReview: z.boolean(),
  detail: z.string().min(1),
  basis: Basis,
});
export type ScopeNote = z.infer<typeof ScopeNote>;

export const Nuance = z.object({
  title: z.string().min(1),
  detail: z.string().min(1),
  basis: Basis,
});
export type Nuance = z.infer<typeof Nuance>;

export const Blocker = z.object({
  problem: z.string().min(1),
  symptom: z.string().min(1).describe("What the developer sees"),
  fix: z.string().min(1).describe("What to do next"),
  basis: Basis,
});
export type Blocker = z.infer<typeof Blocker>;

export const Guide = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  appName: z.string().min(1),
  website: z.string().url(),
  developerPortal: z.string().url(),
  category: z.string().min(1),
  authType: z.string().min(1).describe("e.g. 'OAuth 2.0 authorization code', 'OAuth 2.0 with PKCE'"),
  summary: z.string().min(1).describe("Two or three plain sentences: what it takes and the main catch"),
  difficulty: z.object({
    score: z.number().int().min(1).max(5),
    rationale: z.string().min(1),
  }),
  time: z.object({
    toFirstConnection: DurationRange.describe("Hands-on time until you can connect your own account"),
    humanEffort: DurationRange.describe("Total hands-on work for you to reach production, excluding waiting"),
    calendarToProduction: DurationRange.describe("Elapsed time to production, including review waits"),
    approvalWait: DurationRange.nullable().describe("Typical review wait, or null when there is no review"),
    confidence: Confidence,
    notes: z.string().min(1),
    basis: Basis,
  }),
  stages: z.array(Stage).min(1),
  requirements: z.array(Requirement),
  scopes: z.array(ScopeNote),
  nuances: z.array(Nuance),
  blockers: z.array(Blocker),
  composio: z.object({
    managedAuth: z.enum(["yes", "no", "partial", "unknown"]),
    detail: z.string().min(1),
    whenToUseOwnApp: z.string().min(1),
    basis: Basis,
  }),
  uncertain: z.array(z.string()).describe("Open questions we could not settle"),
  sources: z.array(SourceRef).min(1),
  meta: z.object({
    origin: z.enum(["curated", "generated"]),
    lastVerified: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    model: z.string().optional(),
    generatedAt: z.string().optional(),
    reviewNotes: z.string().optional().describe("For curated guides: what a human checked or corrected"),
  }),
});
export type Guide = z.infer<typeof Guide>;

/** Cross-field checks that zod's shape can't express. Returns human-readable problems. */
export function lintGuide(guide: Guide): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const s of guide.sources) {
    if (ids.has(s.id)) problems.push(`Duplicate source id "${s.id}"`);
    ids.add(s.id);
  }
  const bases: Array<[string, Basis]> = [
    ["time", guide.time.basis],
    ["composio", guide.composio.basis],
    ...guide.stages.flatMap((st, i) => st.steps.map((s, j) => [`stages[${i}].steps[${j}]`, s.basis] as [string, Basis])),
    ...guide.requirements.map((r, i) => [`requirements[${i}]`, r.basis] as [string, Basis]),
    ...guide.scopes.map((r, i) => [`scopes[${i}]`, r.basis] as [string, Basis]),
    ...guide.nuances.map((r, i) => [`nuances[${i}]`, r.basis] as [string, Basis]),
    ...guide.blockers.map((r, i) => [`blockers[${i}]`, r.basis] as [string, Basis]),
  ];
  for (const [where, b] of bases) {
    for (const id of b.sourceIds) if (!ids.has(id)) problems.push(`${where} cites unknown source "${id}"`);
    if ((b.level === "sourced" || b.level === "reported") && b.sourceIds.length === 0)
      problems.push(`${where} is "${b.level}" but cites no source`);
  }
  for (const [name, r] of Object.entries({
    toFirstConnection: guide.time.toFirstConnection,
    humanEffort: guide.time.humanEffort,
    calendarToProduction: guide.time.calendarToProduction,
    ...(guide.time.approvalWait ? { approvalWait: guide.time.approvalWait } : {}),
  })) {
    if (r.min > r.max) problems.push(`time.${name}: min is greater than max`);
  }
  return problems;
}

/** Share of evidence-carrying claims at each level, for the evidence bar. */
export function evidenceMix(guide: Guide): Record<EvidenceLevel, number> {
  const counts = Object.fromEntries(EVIDENCE_LEVELS.map((l) => [l, 0])) as Record<EvidenceLevel, number>;
  const all: Basis[] = [
    guide.time.basis,
    guide.composio.basis,
    ...guide.stages.flatMap((s) => s.steps.map((x) => x.basis)),
    ...guide.requirements.map((x) => x.basis),
    ...guide.scopes.map((x) => x.basis),
    ...guide.nuances.map((x) => x.basis),
    ...guide.blockers.map((x) => x.basis),
  ];
  for (const b of all) counts[b.level]++;
  return counts;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\.(com|io|dev|app|ai|co|org|net)(\/.*)?$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
