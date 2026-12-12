import { NextRequest } from "next/server";
import { generateGuide } from "@/lib/agent/generate";
import { config } from "@/lib/config";
import { slugify } from "@/lib/guide-schema";
import { matchCurated } from "@/lib/library";
import { cleanAppInput, clientIp } from "@/lib/request";
import { encodeEvent, type StreamEvent } from "@/lib/sse";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Research with web search takes a few minutes.
export const maxDuration = 300;

function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status });
}

export async function POST(req: NextRequest) {
  let body: { app?: unknown; refresh?: unknown; accessCode?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { code: "bad_json", message: "Send JSON like {\"app\": \"Linear\"}." });
  }
  const app = cleanAppInput(body.app);
  if (!app) return json(400, { code: "bad_app", message: "Enter an app name or website (2 to 100 characters)." });
  const slug = slugify(app);
  if (!slug) return json(400, { code: "bad_app", message: "That doesn't look like an app name." });
  const refresh = body.refresh === true;
  const store = getStore();

  // Curated guides and recent generated ones are answered instantly and cost nothing.
  const curated = matchCurated(app);
  if (curated && !refresh) return streamOnce({ type: "done", slug: curated.slug, url: `/guides/${curated.slug}`, cached: true });
  const existing = await store.get(slug);
  if (existing && !refresh && existing.meta.generatedAt) {
    const ageDays = (Date.now() - Date.parse(existing.meta.generatedAt)) / 86_400_000;
    if (ageDays < config.cacheDays) return streamOnce({ type: "done", slug, url: `/guides/${slug}`, cached: true });
  }

  if (!config.anthropicConfigured) {
    return json(503, {
      code: "not_configured",
      message: "Live generation isn't set up on this deployment yet: ANTHROPIC_API_KEY is missing. The curated guides still work.",
    });
  }
  if (config.accessCode && body.accessCode !== config.accessCode) {
    return json(401, { code: "access_code", message: "This deployment needs an access code for live generation." });
  }

  // Take the lock first, so a visitor who arrives while another run is writing
  // this guide waits for it instead of spending their own quota.
  const lockKey = `gen:${slug}`;
  if (!(await store.tryLock(lockKey, 330))) {
    return json(409, {
      code: "in_progress",
      slug,
      message: "A guide for this app is being written right now. This page will open it when it's ready.",
    });
  }

  const ip = clientIp(req.headers);
  const hourly = await store.incr(`rl:ip:${ip}:${new Date().toISOString().slice(0, 13)}`, 3600);
  const daily = hourly > config.perIpPerHour ? 0 : await store.incr(`rl:day:${new Date().toISOString().slice(0, 10)}`, 86400);
  if (hourly > config.perIpPerHour || daily > config.perDay) {
    await store.unlock(lockKey);
    return hourly > config.perIpPerHour
      ? json(429, { code: "rate_limited", message: `You can generate ${config.perIpPerHour} guides an hour. Try again later.` })
      : json(429, { code: "daily_cap", message: "This deployment has reached today's limit for new guides. Try again tomorrow." });
  }

  const abort = new AbortController();
  req.signal.addEventListener("abort", () => abort.abort(), { once: true });
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: StreamEvent) => {
        try {
          controller.enqueue(encoder.encode(encodeEvent(ev)));
        } catch {
          // client went away
        }
      };
      // Keep proxies from closing a quiet connection during long fetches.
      const ping = setInterval(() => send({ type: "ping" }), 15_000);
      try {
        for await (const ev of generateGuide({ app, slug, model: config.model, effort: config.effort, signal: abort.signal })) {
          if (ev.type === "guide") {
            await store.put(ev.guide);
            send({ type: "done", slug, url: `/guides/${slug}`, cached: false });
          } else {
            send(ev);
          }
        }
      } catch (err) {
        console.error("[generate] unexpected failure", err);
        send({ type: "error", code: "internal", message: "Something went wrong while generating the guide." });
      } finally {
        clearInterval(ping);
        await store.unlock(`gen:${slug}`).catch(() => {});
        controller.close();
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

function streamOnce(ev: StreamEvent) {
  return new Response(encodeEvent(ev), {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
