"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { matchCurated } from "@/lib/guides";

const SUGGESTIONS = ["Zoom", "Salesforce", "Dropbox", "Microsoft Outlook", "X (Twitter)", "Spotify"];

export default function LookupForm({ autoFocus = false }: { autoFocus?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");

  function go(value: string) {
    const v = value.trim();
    if (!v) return;
    const hit = matchCurated(v);
    router.push(hit ? `/guides/${hit.slug}` : `/generate?app=${encodeURIComponent(v)}`);
  }

  return (
    <div className="lookup">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(q);
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="App name or website, e.g. Zoom or zoom.us"
          aria-label="App name or website"
          autoFocus={autoFocus}
        />
        <button type="submit">Get guide →</button>
      </form>
      <div className="suggest">
        Not in the library? The agent researches it live (about 1–3 minutes). Try:{" "}
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" className="chip" onClick={() => go(s)}>
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}
