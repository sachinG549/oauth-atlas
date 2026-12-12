import type { DurationRange, Guide } from "./guide-schema";
import { ACTORS, type Actor } from "./guide-schema";

const SINGULAR: Record<DurationRange["unit"], string> = {
  minutes: "minute",
  hours: "hour",
  days: "day",
  weeks: "week",
  months: "month",
};

export function formatRange(r: DurationRange | null | undefined): string {
  if (!r) return "No review";
  if (r.max === 0) return "None";
  const unit = r.max === 1 ? SINGULAR[r.unit] : r.unit;
  if (r.min === r.max) return `${r.min} ${unit}`;
  return `${r.min}–${r.max} ${unit}`;
}

export function actorCounts(guide: Guide): Record<Actor, number> {
  const counts = Object.fromEntries(ACTORS.map((a) => [a, 0])) as Record<Actor, number>;
  for (const s of guide.stages) for (const st of s.steps) counts[st.actor]++;
  return counts;
}

export function formatDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
