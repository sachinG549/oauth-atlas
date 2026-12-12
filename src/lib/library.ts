import { Guide, lintGuide, slugify } from "./guide-schema";
import github from "../../data/guides/github.json";
import slack from "../../data/guides/slack.json";
import hubspot from "../../data/guides/hubspot.json";
import google from "../../data/guides/google.json";
import meta from "../../data/guides/meta.json";

/**
 * The curated library. Guides are parsed at module load, so a broken guide
 * fails the build instead of rendering half a page in production.
 */
function load(raw: unknown, file: string): Guide {
  const parsed = Guide.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Curated guide ${file} is invalid: ${parsed.error.issues.map((i) => i.path.join(".") + " " + i.message).join("; ")}`);
  }
  const problems = lintGuide(parsed.data);
  if (problems.length) throw new Error(`Curated guide ${file} has problems: ${problems.join("; ")}`);
  return parsed.data;
}

export const CURATED: readonly Guide[] = [
  load(github, "github.json"),
  load(hubspot, "hubspot.json"),
  load(slack, "slack.json"),
  load(meta, "meta.json"),
  load(google, "google.json"),
].sort((a, b) => a.difficulty.score - b.difficulty.score);

/** Names people type that should land on a curated guide. */
const ALIASES: Record<string, string> = {
  github: "github",
  "github-app": "github",
  slack: "slack",
  hubspot: "hubspot",
  google: "google",
  gmail: "google",
  "google-drive": "google",
  "google-calendar": "google",
  "google-workspace": "google",
  googlesheets: "google",
  "google-sheets": "google",
  drive: "google",
  meta: "meta",
  facebook: "meta",
  instagram: "meta",
  "facebook-pages": "meta",
  "instagram-business": "meta",
};

export function curatedBySlug(slug: string): Guide | undefined {
  return CURATED.find((g) => g.slug === slug);
}

/** Map free text (a name or a URL) to a curated slug, if one fits. */
export function matchCurated(input: string): Guide | undefined {
  const slug = slugify(input);
  const target = ALIASES[slug] ?? slug;
  return curatedBySlug(target);
}
