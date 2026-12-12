"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function GenerateBox({ examples }: { examples: string[] }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const go = (app: string) => {
    const v = app.trim();
    if (v.length < 2) return;
    router.push(`/generate?app=${encodeURIComponent(v)}`);
  };
  return (
    <form
      className="genbox"
      onSubmit={(e) => {
        e.preventDefault();
        go(value);
      }}
    >
      <label htmlFor="app" className="sr-only">
        App name or website
      </label>
      <input
        id="app"
        name="app"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Any app: Linear, Zoom, salesforce.com…"
        maxLength={100}
        autoComplete="off"
      />
      <button type="submit" disabled={value.trim().length < 2}>
        Get the guide
      </button>
      <p className="muted small">
        Try{" "}
        {examples.map((ex, i) => (
          <span key={ex}>
            <button type="button" className="linklike" onClick={() => go(ex)}>
              {ex}
            </button>
            {i < examples.length - 1 ? ", " : ""}
          </span>
        ))}
        . Apps in the library open at once. Others are researched live by an agent, which takes a few minutes.
      </p>
    </form>
  );
}
