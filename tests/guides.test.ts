import { describe, expect, it } from "vitest";
import { Guide, evidenceMix, lintGuide, slugify } from "@/lib/guide-schema";
import { CURATED, matchCurated } from "@/lib/library";

describe("curated library", () => {
  it("has five guides spanning the difficulty range", () => {
    expect(CURATED.map((g) => g.slug).sort()).toEqual(["github", "google", "hubspot", "meta", "slack"]);
    const scores = CURATED.map((g) => g.difficulty.score);
    expect(Math.min(...scores)).toBeLessThanOrEqual(2);
    expect(Math.max(...scores)).toBe(5);
  });

  it.each(CURATED.map((g) => [g.slug, g] as const))("%s validates and lints clean", (_slug, g) => {
    expect(Guide.safeParse(g).success).toBe(true);
    expect(lintGuide(g)).toEqual([]);
  });

  it("never claims hands-on testing nobody did", () => {
    for (const g of CURATED) expect(evidenceMix(g).tested).toBe(0);
  });

  it("matches names, aliases and URLs to library guides", () => {
    expect(matchCurated("GitHub")?.slug).toBe("github");
    expect(matchCurated("gmail")?.slug).toBe("google");
    expect(matchCurated("Google Drive")?.slug).toBe("google");
    expect(matchCurated("https://www.instagram.com")?.slug).toBe("meta");
    expect(matchCurated("slack.com")?.slug).toBe("slack");
    expect(matchCurated("Linear")).toBeUndefined();
  });
});

describe("slugify", () => {
  it.each([
    ["Linear", "linear"],
    ["https://www.salesforce.com/", "salesforce"],
    ["Google Calendar", "google-calendar"],
    ["  Zoom!! ", "zoom"],
    ["linear.app", "linear"],
  ])("%s -> %s", (input, out) => expect(slugify(input)).toBe(out));
});

describe("lintGuide", () => {
  it("flags unknown sources and sourced claims with no source", () => {
    const g = structuredClone(CURATED[0]!);
    g.nuances[0]!.basis = { level: "sourced", sourceIds: [] };
    g.blockers[0]!.basis = { level: "reported", sourceIds: ["nope"] };
    g.time.toFirstConnection = { min: 5, max: 1, unit: "hours" };
    const problems = lintGuide(g);
    expect(problems.some((p) => p.includes("cites no source"))).toBe(true);
    expect(problems.some((p) => p.includes('unknown source "nope"'))).toBe(true);
    expect(problems.some((p) => p.includes("min is greater than max"))).toBe(true);
  });
});
