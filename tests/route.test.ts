import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryStore, setStore } from "@/lib/store";
import { parseEvents } from "@/lib/sse";

vi.mock("@/lib/agent/generate", async (orig) => {
  const real = await orig<typeof import("@/lib/agent/generate")>();
  const { CURATED } = await import("@/lib/library");
  return {
    ...real,
    generateGuide: async function* ({ slug }: { slug: string }) {
      yield { type: "search", query: "q" };
      yield { type: "guide", guide: { ...CURATED[0]!, slug, meta: { origin: "generated", lastVerified: "2026-12-12", generatedAt: new Date().toISOString() } } };
    },
  };
});

const { POST } = await import("@/app/api/generate/route");

function req(body: unknown, ip = "1.2.3.4") {
  return new Request("http://localhost/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  }) as never;
}

async function readAll(res: Response) {
  return parseEvents(await res.text()).events;
}

describe("POST /api/generate", () => {
  beforeEach(() => {
    setStore(new MemoryStore());
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    vi.stubEnv("GENERATE_ACCESS_CODE", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("rejects bad input", async () => {
    expect((await POST(req({ app: "" }))).status).toBe(400);
  });

  it("answers library apps instantly without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const events = await readAll(await POST(req({ app: "Gmail" })));
    expect(events).toEqual([{ type: "done", slug: "google", url: "/guides/google", cached: true }]);
  });

  it("explains when live generation isn't configured", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const res = await POST(req({ app: "Linear" }));
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("not_configured");
  });

  it("generates, stores and then serves from cache", async () => {
    const events = await readAll(await POST(req({ app: "Linear" })));
    expect(events.map((e) => e.type)).toEqual(["search", "done"]);
    const again = await readAll(await POST(req({ app: "linear" })));
    expect(again).toEqual([{ type: "done", slug: "linear", url: "/guides/linear", cached: true }]);
  });

  it("requires the access code when one is set", async () => {
    vi.stubEnv("GENERATE_ACCESS_CODE", "letmein");
    expect((await POST(req({ app: "Linear" }))).status).toBe(401);
    expect((await POST(req({ app: "Linear", accessCode: "letmein" }))).status).toBe(200);
  });

  it("rate limits per IP", async () => {
    vi.stubEnv("GENERATE_LIMIT_PER_IP_PER_HOUR", "2");
    expect((await POST(req({ app: "A1", refresh: true }))).status).toBe(200);
    expect((await POST(req({ app: "A2", refresh: true }))).status).toBe(200);
    expect((await POST(req({ app: "A3", refresh: true }))).status).toBe(429);
    expect((await POST(req({ app: "A4", refresh: true }, "5.6.7.8"))).status).toBe(200);
  });
});

describe("POST /api/generate concurrency", () => {
  beforeEach(() => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    vi.stubEnv("GENERATE_LIMIT_PER_IP_PER_HOUR", "1");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("tells a second visitor to wait without using their quota", async () => {
    const store = new MemoryStore();
    setStore(store);
    await store.tryLock("gen:notion", 60);
    const res = await POST(req({ app: "Notion" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "in_progress", slug: "notion" });
    // Quota untouched: this visitor can still start their own run.
    expect((await POST(req({ app: "Zoom" }))).status).toBe(200);
  });

  it("releases the lock when a visitor is rate limited", async () => {
    const store = new MemoryStore();
    setStore(store);
    await POST(req({ app: "Zoom" }));
    expect((await POST(req({ app: "Asana" }))).status).toBe(429);
    expect(await store.tryLock("gen:asana", 60)).toBe(true);
  });
});
