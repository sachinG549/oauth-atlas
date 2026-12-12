"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { parseEvents, type StreamEvent } from "@/lib/sse";

type Item = { id: number; kind: string; text: string; href?: string };
type Phase = "starting" | "running" | "waiting" | "done" | "error" | "needs_code";

export function LiveRun({ app, refresh = false }: { app: string; refresh?: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [phase, setPhase] = useState<Phase>("starting");
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [doneUrl, setDoneUrl] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [attempt, setAttempt] = useState(0);
  const startedAt = useRef<number>(0);
  const [elapsed, setElapsed] = useState(0);
  const nextId = useRef(0);

  useEffect(() => {
    if (phase !== "running" && phase !== "starting" && phase !== "waiting") return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - startedAt.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    const ctrl = new AbortController();
    startedAt.current = Date.now();
    setItems([]);
    setError(null);
    setPhase("starting");
    const add = (kind: string, text: string, href?: string) =>
      setItems((prev) => [...prev, { id: nextId.current++, kind, text, href }]);

    (async () => {
      let res: Response;
      try {
        res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ app, refresh, accessCode: code || undefined }),
          signal: ctrl.signal,
        });
      } catch {
        if (!ctrl.signal.aborted) {
          setError({ code: "network", message: "Couldn't reach the server. Check your connection and try again." });
          setPhase("error");
        }
        return;
      }
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { code?: string; message?: string; slug?: string };
        if (body.code === "access_code") {
          setPhase("needs_code");
          return;
        }
        if (body.code === "in_progress" && body.slug) {
          setPhase("waiting");
          add("status", "Someone else is researching this app right now. Waiting for their guide.");
          const url = await waitForGuide(body.slug, ctrl.signal);
          if (ctrl.signal.aborted) return;
          if (url) {
            setDoneUrl(url);
            setPhase("done");
            router.push(url);
          } else {
            setError({ code: "in_progress", message: "The other run didn't finish. Try again." });
            setPhase("error");
          }
          return;
        }
        setError({ code: body.code ?? String(res.status), message: body.message ?? "Something went wrong." });
        setPhase("error");
        return;
      }
      setPhase("running");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let finished = false;
      const handle = (ev: StreamEvent) => {
        switch (ev.type) {
          case "status":
            add("status", ev.message);
            break;
          case "note":
            add("note", ev.text);
            break;
          case "thinking":
            add("thinking", ev.text);
            break;
          case "search":
            add("search", `Searched: ${ev.query}`);
            break;
          case "fetch":
            add("fetch", `Read ${ev.url}`, ev.url);
            break;
          case "results":
            add("results", `${ev.count} results`);
            break;
          case "validation":
            add("validation", `Fixing ${ev.problems.length} problem(s) in the draft`);
            break;
          case "error":
            finished = true;
            setError({ code: ev.code, message: ev.message });
            setPhase("error");
            break;
          case "done":
            finished = true;
            setDoneUrl(ev.url);
            setPhase("done");
            router.push(ev.url);
            break;
        }
      };
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const { events, rest } = parseEvents(buf);
          buf = rest;
          events.forEach(handle);
        }
      } catch {
        if (ctrl.signal.aborted) return;
      }
      if (!finished && !ctrl.signal.aborted) {
        setError({ code: "disconnected", message: "The connection closed before the guide was finished. Try again." });
        setPhase("error");
      }
    })();
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app, refresh, attempt]);

  return (
    <div className="liverun">
      <div className="liverun-head">
        <h1>{app}</h1>
        <p className="muted">
          {phase === "starting" && "Starting…"}
          {phase === "running" && `An agent is researching this app · ${elapsed}s`}
          {phase === "waiting" && `Waiting for another visitor's run · ${elapsed}s`}
          {phase === "done" && "Done. Opening the guide…"}
          {phase === "error" && "Stopped"}
          {phase === "needs_code" && "Access code needed"}
        </p>
      </div>

      {phase === "needs_code" ? (
        <form
          className="genbox"
          onSubmit={(e) => {
            e.preventDefault();
            setAttempt((a) => a + 1);
          }}
        >
          <label htmlFor="code">This deployment asks for an access code before running the live agent.</label>
          <input id="code" type="password" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
          <button type="submit" disabled={!code}>
            Continue
          </button>
        </form>
      ) : null}

      {error ? (
        <div className="callout error" role="alert">
          <p className="strong">{error.message}</p>
          <p>
            {error.code === "not_configured" ? (
              <>
                Browse the <Link href="/">library</Link> in the meantime.
              </>
            ) : (
              <button type="button" className="linklike" onClick={() => setAttempt((a) => a + 1)}>
                Try again
              </button>
            )}
          </p>
        </div>
      ) : null}

      <ol className="timeline" aria-live="polite">
        {items.map((it) => (
          <li key={it.id} className={`tl-${it.kind}`}>
            {it.href ? (
              <a href={it.href} target="_blank" rel="noopener noreferrer">
                {it.text}
              </a>
            ) : (
              it.text
            )}
          </li>
        ))}
        {phase === "running" || phase === "waiting" ? <li className="tl-pending">Working…</li> : null}
      </ol>
      {doneUrl ? (
        <p>
          <Link href={doneUrl}>Open the guide</Link>
        </p>
      ) : null}
    </div>
  );
}

/** Poll for a guide another visitor's run is writing. Returns its URL, or null after about six minutes. */
async function waitForGuide(slug: string, signal: AbortSignal): Promise<string | null> {
  for (let i = 0; i < 36 && !signal.aborted; i++) {
    await new Promise((r) => setTimeout(r, 10_000));
    try {
      const res = await fetch(`/api/guides/${encodeURIComponent(slug)}`, { signal, cache: "no-store" });
      if (res.ok) return `/guides/${slug}`;
    } catch {
      // keep waiting
    }
  }
  return null;
}
