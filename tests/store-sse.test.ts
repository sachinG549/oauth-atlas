import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CURATED } from "@/lib/library";
import { encodeEvent, parseEvents } from "@/lib/sse";
import { FileStore, MemoryStore } from "@/lib/store";
import { cleanAppInput } from "@/lib/request";

const sample = () => ({ ...structuredClone(CURATED[0]!), slug: "sample", meta: { origin: "generated" as const, lastVerified: "2026-12-12", generatedAt: "2026-12-12T00:00:00Z" } });

describe("stores", () => {
  it("memory store counts, locks and lists", async () => {
    const s = new MemoryStore();
    expect(await s.incr("k", 60)).toBe(1);
    expect(await s.incr("k", 60)).toBe(2);
    expect(await s.tryLock("a", 60)).toBe(true);
    expect(await s.tryLock("a", 60)).toBe(false);
    await s.unlock("a");
    expect(await s.tryLock("a", 60)).toBe(true);
    await s.put(sample());
    expect((await s.get("sample"))?.appName).toBe(CURATED[0]!.appName);
    expect(await s.recent(5)).toHaveLength(1);
  });

  it("file store survives a restart", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "atlas-"));
    await new FileStore(dir).put(sample());
    const again = new FileStore(dir);
    expect((await again.get("sample"))?.slug).toBe("sample");
  });
});

describe("sse", () => {
  it("round-trips events split across chunks", () => {
    const wire = encodeEvent({ type: "search", query: "a" }) + encodeEvent({ type: "done", slug: "s", url: "/guides/s", cached: false });
    const first = parseEvents(wire.slice(0, 30));
    expect(first.events).toHaveLength(0);
    const second = parseEvents(first.rest + wire.slice(30));
    expect(second.events.map((e) => e.type)).toEqual(["search", "done"]);
    expect(second.rest).toBe("");
  });
});

describe("cleanAppInput", () => {
  it("accepts names and rejects junk", () => {
    expect(cleanAppInput("  Linear  ")).toBe("Linear");
    expect(cleanAppInput("<script>x</script>")).toBe("script x /script");
    expect(cleanAppInput("a")).toBeNull();
    expect(cleanAppInput("x".repeat(101))).toBeNull();
    expect(cleanAppInput(42)).toBeNull();
  });
});
