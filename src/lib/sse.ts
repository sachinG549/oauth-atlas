import type { GenEvent } from "./agent/generate";

export type StreamEvent = GenEvent | { type: "done"; slug: string; url: string; cached: boolean } | { type: "ping" };

export function encodeEvent(ev: StreamEvent): string {
  return `event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`;
}

/** Parse a server-sent-events buffer. Returns parsed events and the unconsumed tail. */
export function parseEvents(buffer: string): { events: StreamEvent[]; rest: string } {
  const events: StreamEvent[] = [];
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  for (const part of parts) {
    const data = part
      .split("\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => l.slice(6))
      .join("\n");
    if (!data) continue;
    try {
      events.push(JSON.parse(data) as StreamEvent);
    } catch {
      // ignore malformed frames
    }
  }
  return { events, rest };
}
