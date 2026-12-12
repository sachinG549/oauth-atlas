import type { BetaMessage, BetaRawMessageStreamEvent, MessageCreateParamsStreaming } from "@anthropic-ai/sdk/resources/beta/messages";
import type { StreamFactory, TurnStream } from "@/lib/agent/generate";

type Block = Record<string, unknown> & { type: string };

/** Turn a scripted assistant message into the stream events the SDK would emit. */
export function scriptedTurn(content: Block[], stop_reason: string): TurnStream {
  const events: BetaRawMessageStreamEvent[] = [];
  content.forEach((block, index) => {
    if (block.type === "tool_use" || block.type === "server_tool_use") {
      events.push({ type: "content_block_start", index, content_block: { ...block, input: {} } } as never);
      events.push({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) } } as never);
    } else if (block.type === "text") {
      events.push({ type: "content_block_start", index, content_block: { ...block, text: "" } } as never);
      events.push({ type: "content_block_delta", index, delta: { type: "text_delta", text: block.text } } as never);
    } else {
      events.push({ type: "content_block_start", index, content_block: block } as never);
    }
    events.push({ type: "content_block_stop", index } as never);
  });
  const message = { id: "msg_test", type: "message", role: "assistant", model: "test", content, stop_reason, usage: {} } as unknown as BetaMessage;
  return {
    async *[Symbol.asyncIterator]() {
      for (const e of events) yield e;
    },
    finalMessage: async () => message,
    abort: () => {},
  };
}

/** A factory that plays back turns in order and records each request. */
export function scriptedFactory(turns: Array<() => TurnStream>): StreamFactory & { calls: MessageCreateParamsStreaming[] } {
  const calls: MessageCreateParamsStreaming[] = [];
  const f = ((params: MessageCreateParamsStreaming) => {
    calls.push(structuredClone(params));
    const next = turns.shift();
    if (!next) throw new Error("no more scripted turns");
    return next();
  }) as StreamFactory & { calls: MessageCreateParamsStreaming[] };
  f.calls = calls;
  return f;
}
