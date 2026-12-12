import Anthropic from "@anthropic-ai/sdk";
import type {
  BetaContentBlock,
  BetaMessage,
  BetaMessageParam,
  BetaRawMessageStreamEvent,
  BetaToolResultBlockParam,
  BetaToolUseBlock,
  BetaToolUnion,
  MessageCreateParamsStreaming,
} from "@anthropic-ai/sdk/resources/beta/messages";
import { z } from "zod";
import { Basis, Guide, lintGuide } from "../guide-schema";
import { SUBMIT_TOOL_DESCRIPTION, SYSTEM_PROMPT, userPrompt } from "./prompt";

/** What the browser sees while a guide is being written. */
export type GenEvent =
  | { type: "status"; message: string }
  | { type: "note"; text: string }
  | { type: "thinking"; text: string }
  | { type: "search"; query: string }
  | { type: "fetch"; url: string }
  | { type: "results"; count: number }
  | { type: "validation"; problems: string[] }
  | { type: "guide"; guide: Guide; cached?: boolean }
  | { type: "error"; message: string; code: string };

/** The draft the model submits: everything but the fields we own. */
export const GuideDraft = Guide.omit({ slug: true, meta: true });
export type GuideDraft = z.infer<typeof GuideDraft>;

function submitToolSchema() {
  const schema = z.toJSONSchema(GuideDraft) as Record<string, unknown>;
  delete schema.$schema;
  return schema as { type: "object"; [k: string]: unknown };
}

/** Minimal surface of the SDK stream we use, so tests can supply a fake. */
export interface TurnStream extends AsyncIterable<BetaRawMessageStreamEvent> {
  finalMessage(): Promise<BetaMessage>;
  abort(): void;
}
export type StreamFactory = (params: MessageCreateParamsStreaming) => TurnStream;

export interface GenerateOptions {
  app: string;
  slug: string;
  stream?: StreamFactory;
  model?: string;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  /** Model turns before we give up. Server tools run inside a turn, so this is small. */
  maxTurns?: number;
  today?: string;
  signal?: AbortSignal;
}

export const DEFAULT_MODEL = "claude-opus-5-5";

export function defaultStreamFactory(): StreamFactory {
  const client = new Anthropic();
  return (params) => client.beta.messages.stream(params);
}

/** Normalise URLs so "https://x.com/a/" and "http://www.x.com/a#b" compare equal. */
export function normalizeUrl(u: string): string {
  try {
    const url = new URL(u);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    const p = url.pathname.replace(/\/+$/, "");
    return `${host}${p}${url.search}`;
  } catch {
    return u.trim().toLowerCase();
  }
}

/**
 * Turn the model's draft into a stored guide, enforcing the rules a prompt
 * alone can't guarantee:
 * - the generator never ran a setup, so "tested" and "probed" are downgraded;
 * - a source the model never saw during this run can't back a "sourced" claim.
 */
export function finalizeDraft(
  draft: GuideDraft,
  ctx: { slug: string; model: string; today: string; seenUrls: Set<string>; now?: Date },
): { guide: Guide; adjustments: string[] } {
  const adjustments: string[] = [];
  const unseen = new Set(
    draft.sources.filter((s) => ctx.seenUrls.size > 0 && !ctx.seenUrls.has(normalizeUrl(s.url))).map((s) => s.id),
  );
  if (unseen.size) adjustments.push(`${unseen.size} cited source(s) never appeared in this run's research`);

  const fix = (b: Basis): Basis => {
    let level = b.level;
    let note = b.note;
    if (level === "tested" || level === "probed") {
      level = b.sourceIds.length ? "sourced" : "inferred";
      note = [note, "Downgraded: the generator cannot run setups or probes itself."].filter(Boolean).join(" ");
    }
    if ((level === "sourced" || level === "reported") && b.sourceIds.length && b.sourceIds.every((id) => unseen.has(id))) {
      level = "inferred";
      note = [note, "Downgraded: the cited page was not opened or returned by search during research."].filter(Boolean).join(" ");
    }
    return { ...b, level, note };
  };

  const guide: Guide = {
    ...draft,
    slug: ctx.slug,
    time: { ...draft.time, basis: fix(draft.time.basis) },
    composio: { ...draft.composio, basis: fix(draft.composio.basis) },
    stages: draft.stages.map((s) => ({ ...s, steps: s.steps.map((x) => ({ ...x, basis: fix(x.basis) })) })),
    requirements: draft.requirements.map((x) => ({ ...x, basis: fix(x.basis) })),
    scopes: draft.scopes.map((x) => ({ ...x, basis: fix(x.basis) })),
    nuances: draft.nuances.map((x) => ({ ...x, basis: fix(x.basis) })),
    blockers: draft.blockers.map((x) => ({ ...x, basis: fix(x.basis) })),
    uncertain: unseen.size
      ? [...draft.uncertain, "Some cited pages were not opened during research; claims resting only on them are marked inferred."]
      : draft.uncertain,
    meta: {
      origin: "generated",
      lastVerified: ctx.today,
      model: ctx.model,
      generatedAt: (ctx.now ?? new Date()).toISOString(),
    },
  };
  return { guide, adjustments };
}

/** Problems with a submitted draft, phrased for the model to fix. */
export function checkDraft(input: unknown): { draft?: GuideDraft; problems: string[] } {
  const parsed = GuideDraft.safeParse(input);
  if (!parsed.success) {
    return {
      problems: parsed.error.issues.slice(0, 25).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    };
  }
  const asGuide = { ...parsed.data, slug: "draft", meta: { origin: "generated" as const, lastVerified: "2000-01-01" } };
  const problems = lintGuide(asGuide);
  return problems.length ? { problems } : { draft: parsed.data, problems: [] };
}

interface BlockState {
  kind: string;
  name?: string;
  json: string;
  text: string;
}

const MAX_NOTE = 400;
const clip = (s: string) => (s.length > MAX_NOTE ? s.slice(0, MAX_NOTE - 1) + "…" : s);

/**
 * Research an app and write its guide, yielding progress as it goes.
 * Never throws for expected failures: they arrive as an "error" event.
 */
export async function* generateGuide(opts: GenerateOptions): AsyncGenerator<GenEvent> {
  const model = opts.model ?? DEFAULT_MODEL;
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const maxTurns = opts.maxTurns ?? 8;
  const makeStream = opts.stream ?? defaultStreamFactory();
  const seenUrls = new Set<string>();

  const tools: BetaToolUnion[] = [
    { type: "web_search_20260318", name: "web_search", max_uses: 14 },
    { type: "web_fetch_20260318", name: "web_fetch", max_uses: 14, max_content_tokens: 30000 },
    {
      name: "submit_guide",
      description: SUBMIT_TOOL_DESCRIPTION,
      input_schema: submitToolSchema(),
      eager_input_streaming: true,
    },
  ];

  const messages: BetaMessageParam[] = [{ role: "user", content: userPrompt(opts.app, today) }];
  let nudges = 0;
  let invalidSubmissions = 0;

  yield { type: "status", message: `Researching ${opts.app}` };

  for (let turn = 0; turn < maxTurns; turn++) {
    if (opts.signal?.aborted) return;
    const stream = makeStream({
      model,
      max_tokens: 64000,
      stream: true,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      cache_control: { type: "ephemeral" },
      thinking: { type: "adaptive", display: "summarized" },
      output_config: { effort: opts.effort ?? "high" },
      system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
      tools,
      messages,
    });
    const onAbort = () => stream.abort();
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    const blocks = new Map<number, BlockState>();
    let final: BetaMessage;
    try {
      for await (const ev of stream) {
        if (ev.type === "content_block_start") {
          const b = ev.content_block as BetaContentBlock;
          const state: BlockState = { kind: b.type, json: "", text: "" };
          if (b.type === "server_tool_use" || b.type === "tool_use") state.name = b.name;
          blocks.set(ev.index, state);
          if (b.type === "web_search_tool_result") {
            if (Array.isArray(b.content)) {
              b.content.forEach((r) => seenUrls.add(normalizeUrl(r.url)));
              yield { type: "results", count: b.content.length };
            }
          } else if (b.type === "web_fetch_tool_result") {
            if (b.content.type === "web_fetch_result") seenUrls.add(normalizeUrl(b.content.url));
          } else if (b.type === "tool_use" && b.name === "submit_guide") {
            yield { type: "status", message: "Writing the guide" };
          }
        } else if (ev.type === "content_block_delta") {
          const st = blocks.get(ev.index);
          if (!st) continue;
          if (ev.delta.type === "input_json_delta") st.json += ev.delta.partial_json;
          else if (ev.delta.type === "text_delta") st.text += ev.delta.text;
          else if (ev.delta.type === "thinking_delta") st.text += ev.delta.thinking;
        } else if (ev.type === "content_block_stop") {
          const st = blocks.get(ev.index);
          if (!st) continue;
          if (st.kind === "server_tool_use") {
            const input = safeJson(st.json) as { query?: string; url?: string } | undefined;
            if (st.name === "web_search" && input?.query) yield { type: "search", query: input.query };
            if (st.name === "web_fetch" && input?.url) {
              seenUrls.add(normalizeUrl(input.url));
              yield { type: "fetch", url: input.url };
            }
          } else if (st.kind === "text" && st.text.trim()) {
            yield { type: "note", text: clip(st.text.trim()) };
          } else if (st.kind === "thinking" && st.text.trim()) {
            yield { type: "thinking", text: clip(st.text.trim()) };
          }
        }
      }
      final = await stream.finalMessage();
    } catch (err) {
      opts.signal?.removeEventListener("abort", onAbort);
      if (opts.signal?.aborted) return;
      yield describeError(err);
      return;
    }
    opts.signal?.removeEventListener("abort", onAbort);

    if (final.stop_reason === "refusal") {
      yield { type: "error", code: "refusal", message: "The model declined to research this app." };
      return;
    }

    // Server tools hit their per-turn iteration limit: hand the turn back unchanged to continue.
    if (final.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: final.content });
      continue;
    }

    const submit = final.content.find(
      (b): b is BetaToolUseBlock => b.type === "tool_use" && b.name === "submit_guide",
    );

    if (!submit) {
      if (nudges++ >= 2) {
        yield { type: "error", code: "no_guide", message: "The research finished without producing a guide." };
        return;
      }
      messages.push({ role: "assistant", content: final.content });
      messages.push({
        role: "user",
        content:
          final.stop_reason === "max_tokens"
            ? "You ran out of room. Stop researching and call submit_guide now with a complete but more concise guide."
            : "Please call submit_guide now with the complete guide.",
      });
      continue;
    }

    // A tool input cut off at max_tokens can still look like valid JSON.
    const truncated = final.stop_reason === "max_tokens";
    const { draft, problems } = truncated
      ? { draft: undefined, problems: ["The guide was cut off because it was too long. Submit a more concise version."] }
      : checkDraft(submit.input);

    if (!draft) {
      yield { type: "validation", problems };
      if (++invalidSubmissions >= 3) {
        yield { type: "error", code: "invalid_guide", message: "The model could not produce a guide that passes validation." };
        return;
      }
      const result: BetaToolResultBlockParam = {
        type: "tool_result",
        tool_use_id: submit.id,
        is_error: true,
        content: `The guide has problems. Fix all of them and call submit_guide again:\n- ${problems.join("\n- ")}`,
      };
      messages.push({ role: "assistant", content: final.content });
      messages.push({ role: "user", content: [result] });
      continue;
    }

    const { guide, adjustments } = finalizeDraft(draft, { slug: opts.slug, model, today, seenUrls });
    if (adjustments.length) yield { type: "status", message: `Checked evidence: ${adjustments.join("; ")}` };
    yield { type: "guide", guide };
    return;
  }

  yield { type: "error", code: "too_many_turns", message: "Research took too many rounds and was stopped." };
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

function describeError(err: unknown): GenEvent {
  if (err instanceof Anthropic.AuthenticationError)
    return { type: "error", code: "auth", message: "The AI provider rejected the API key. Check ANTHROPIC_API_KEY." };
  if (err instanceof Anthropic.RateLimitError)
    return { type: "error", code: "rate_limited", message: "The AI provider is rate limiting requests. Try again in a minute." };
  if (err instanceof Anthropic.BadRequestError)
    return { type: "error", code: "bad_request", message: `The AI provider rejected the request: ${err.message}` };
  if (err instanceof Anthropic.APIError)
    return { type: "error", code: "provider", message: `The AI provider returned an error (${err.status ?? "network"}). Try again.` };
  return { type: "error", code: "internal", message: "Something went wrong while generating the guide. Try again." };
}
