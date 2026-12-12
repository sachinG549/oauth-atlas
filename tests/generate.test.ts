import { describe, expect, it } from "vitest";
import { checkDraft, finalizeDraft, generateGuide, normalizeUrl, type GenEvent, type GuideDraft } from "@/lib/agent/generate";
import github from "../data/guides/github.json";
import { scriptedFactory, scriptedTurn } from "./fake-stream";

function draftFrom(raw: typeof github): GuideDraft {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { slug, meta, ...draft } = structuredClone(raw);
  return draft as unknown as GuideDraft;
}

async function collect(gen: AsyncGenerator<GenEvent>) {
  const out: GenEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

const researchBlocks = (draft: unknown) => [
  { type: "text", text: "Checking GitHub's docs on OAuth apps." },
  { type: "server_tool_use", id: "srv_1", name: "web_search", input: { query: "github oauth app create" } },
  {
    type: "web_search_tool_result",
    tool_use_id: "srv_1",
    content: (draft as { sources: { url: string; title: string }[] }).sources.map((s) => ({
      type: "web_search_result",
      url: s.url,
      title: s.title,
      encrypted_content: "x",
      page_age: null,
    })),
  },
  { type: "server_tool_use", id: "srv_2", name: "web_fetch", input: { url: "https://docs.github.com/en/apps" } },
  { type: "tool_use", id: "tool_1", name: "submit_guide", input: draft },
];

describe("generateGuide", () => {
  it("streams research progress and returns a finalized guide", async () => {
    const draft = draftFrom(github);
    const factory = scriptedFactory([() => scriptedTurn(researchBlocks(draft), "tool_use")]);
    const events = await collect(generateGuide({ app: "GitHub", slug: "github-test", stream: factory, today: "2026-12-12" }));

    expect(events.map((e) => e.type)).toEqual(["status", "note", "search", "results", "fetch", "status", "guide"]);
    const guide = (events.at(-1) as Extract<GenEvent, { type: "guide" }>).guide;
    expect(guide.slug).toBe("github-test");
    expect(guide.meta.origin).toBe("generated");
    expect(guide.meta.lastVerified).toBe("2026-12-12");

    const req = factory.calls[0]!;
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.thinking).toEqual({ type: "adaptive", display: "summarized" });
    expect(req.tools?.map((t) => ("name" in t ? t.name : ""))).toEqual(["web_search", "web_fetch", "submit_guide"]);
    // The app name only ever appears inside the user turn, never in the cached system prompt.
    expect(JSON.stringify(req.system)).not.toContain("<app>");
  });

  it("sends validation problems back and accepts the corrected guide", async () => {
    const good = draftFrom(github);
    const bad = { ...draftFrom(github), difficulty: { score: 9, rationale: "" } };
    const factory = scriptedFactory([
      () => scriptedTurn(researchBlocks(bad), "tool_use"),
      () => scriptedTurn([{ type: "tool_use", id: "tool_2", name: "submit_guide", input: good }], "tool_use"),
    ]);
    const events = await collect(generateGuide({ app: "GitHub", slug: "gh", stream: factory }));
    expect(events.some((e) => e.type === "validation")).toBe(true);
    expect(events.at(-1)?.type).toBe("guide");
    const retry = factory.calls[1]!.messages.at(-1)!;
    expect(JSON.stringify(retry.content)).toContain("is_error");
    expect(JSON.stringify(retry.content)).toContain("difficulty.score");
  });

  it("continues a paused turn by handing it back unchanged", async () => {
    const draft = draftFrom(github);
    const paused = [{ type: "server_tool_use", id: "srv_p", name: "web_search", input: { query: "q" } }];
    const factory = scriptedFactory([() => scriptedTurn(paused, "pause_turn"), () => scriptedTurn(researchBlocks(draft), "tool_use")]);
    const events = await collect(generateGuide({ app: "GitHub", slug: "gh", stream: factory }));
    expect(events.at(-1)?.type).toBe("guide");
    expect(factory.calls[1]!.messages.at(-1)!.role).toBe("assistant");
  });

  it("reports a refusal as an error event", async () => {
    const factory = scriptedFactory([() => scriptedTurn([{ type: "text", text: "" }], "refusal")]);
    const events = await collect(generateGuide({ app: "X", slug: "x", stream: factory }));
    expect(events.at(-1)).toMatchObject({ type: "error", code: "refusal" });
  });

  it("nudges for a guide, then gives up", async () => {
    const t = () => scriptedTurn([{ type: "text", text: "Here is what I found." }], "end_turn");
    const factory = scriptedFactory([t, t, t]);
    const events = await collect(generateGuide({ app: "X", slug: "x", stream: factory }));
    expect(events.at(-1)).toMatchObject({ type: "error", code: "no_guide" });
    expect(factory.calls).toHaveLength(3);
  });

  it("refuses a guide cut off at max_tokens", async () => {
    const draft = draftFrom(github);
    const factory = scriptedFactory([
      () => scriptedTurn([{ type: "tool_use", id: "t", name: "submit_guide", input: draft }], "max_tokens"),
      () => scriptedTurn([{ type: "tool_use", id: "t2", name: "submit_guide", input: draft }], "tool_use"),
    ]);
    const events = await collect(generateGuide({ app: "X", slug: "x", stream: factory }));
    expect(events.find((e) => e.type === "validation")).toBeTruthy();
    expect(events.at(-1)?.type).toBe("guide");
  });

  it("turns provider errors into error events", async () => {
    const factory = scriptedFactory([
      () => ({
        async *[Symbol.asyncIterator]() {
          throw new Error("boom");
        },
        finalMessage: async () => {
          throw new Error("boom");
        },
        abort: () => {},
      }),
    ]);
    const events = await collect(generateGuide({ app: "X", slug: "x", stream: factory }));
    expect(events.at(-1)).toMatchObject({ type: "error", code: "internal" });
  });
});

describe("finalizeDraft", () => {
  it("downgrades tested/probed claims and claims resting on unseen pages", () => {
    const draft = draftFrom(github);
    draft.nuances[0]!.basis = { level: "tested", sourceIds: [] };
    draft.nuances[1]!.basis = { level: "probed", sourceIds: [draft.sources[0]!.id] };
    const unseenId = draft.sources[1]!.id;
    draft.blockers[0]!.basis = { level: "sourced", sourceIds: [unseenId] };
    const seen = new Set(draft.sources.filter((s) => s.id !== unseenId).map((s) => normalizeUrl(s.url)));
    const { guide, adjustments } = finalizeDraft(draft, { slug: "gh", model: "m", today: "2026-12-12", seenUrls: seen });
    expect(guide.nuances[0]!.basis.level).toBe("inferred");
    expect(guide.nuances[1]!.basis.level).toBe("sourced");
    expect(guide.blockers[0]!.basis.level).toBe("inferred");
    expect(adjustments).toHaveLength(1);
    expect(guide.uncertain.at(-1)).toMatch(/not opened/);
  });

  it("normalizes URLs for comparison", () => {
    expect(normalizeUrl("https://www.Example.com/a/")).toBe(normalizeUrl("http://example.com/a#x"));
  });

  it("checkDraft reports schema problems with paths", () => {
    const r = checkDraft({ appName: "x" });
    expect(r.draft).toBeUndefined();
    expect(r.problems.length).toBeGreaterThan(3);
  });
});
