"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { compressToEncodedURIComponent } from "lz-string";
import type { AgentEvent, RunStats } from "@/lib/agent";
import type { EvidenceReport } from "@/lib/evidence";
import type { Guide } from "@/lib/types";
import GuideView from "@/components/GuideView";
import LookupForm from "@/components/LookupForm";

type Step = { icon: string; text: string; sub?: string; at: number };

export default function Generator() {
  const params = useSearchParams();
  const router = useRouter();
  const app = params.get("app") ?? "";
  const fresh = params.get("fresh") === "1";
  const [steps, setSteps] = useState<Step[]>([]);
  const [guide, setGuide] = useState<Guide | null>(null);
  const [report, setReport] = useState<EvidenceReport | null>(null);
  const [stats, setStats] = useState<RunStats | null>(null);
  const [shareUrl, setShareUrl] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const startedRef = useRef(0);
  const ranFor = useRef<string | null>(null);

  useEffect(() => {
    if (!app) return;
    const key = `${app}|${fresh}`;
    if (ranFor.current === key) return; // guard against React strict-mode double run
    ranFor.current = key;
    const ctrl = new AbortController();
    startedRef.current = Date.now();
    setSteps([]);
    setGuide(null);
    setError(null);
    const tick = setInterval(() => setElapsed(Math.round((Date.now() - startedRef.current) / 1000)), 1000);
    const add = (icon: string, text: string, sub?: string) =>
      setSteps((s) => [...s, { icon, text, sub, at: Math.round((Date.now() - startedRef.current) / 1000) }]);

    (async () => {
      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ app, fresh }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) throw new Error(`Request failed (${res.status})`);
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf("\n\n")) >= 0) {
            const chunk = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            const line = chunk.split("\n").find((l) => l.startsWith("data: "));
            if (!line) continue;
            const ev = JSON.parse(line.slice(6)) as AgentEvent | { type: "cached"; id: string };
            switch (ev.type) {
              case "cached":
                router.replace(`/g/${ev.id}?cached=1`);
                return;
              case "status":
                add("🧭", ev.message);
                break;
              case "search":
                add("🔎", `Searching: ${ev.query}`);
                break;
              case "results":
                add("📚", `${ev.count} results`, ev.domains.join(" · "));
                break;
              case "fetch":
                add("📖", "Reading page", ev.url);
                break;
              case "fetched":
                if (!ev.ok) add("⚠️", "Couldn't read page", ev.url);
                break;
              case "thinking":
                add("💭", ev.text);
                break;
              case "writing":
                add("✍️", "Writing the guide and labelling evidence…");
                break;
              case "done": {
                setGuide(ev.guide);
                setReport(ev.report);
                setStats(ev.stats);
                const url = ev.id
                  ? `${window.location.origin}/g/${ev.id}`
                  : `${window.location.origin}/g#${compressToEncodedURIComponent(JSON.stringify(ev.guide))}`;
                setShareUrl(url);
                add("✅", `Done in ${ev.stats.seconds}s`);
                break;
              }
              case "error":
                setError(ev.message);
                break;
            }
          }
        }
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      } finally {
        clearInterval(tick);
      }
    })();
    return () => {
      ctrl.abort();
      clearInterval(tick);
      ranFor.current = null;
    };
  }, [app, fresh, router]);

  if (!app) {
    return (
      <div className="home">
        <h1>Generate a guide</h1>
        <LookupForm autoFocus />
      </div>
    );
  }

  return (
    <div>
      {!guide && (
        <section className="run">
          <h1>Researching {app}…</h1>
          <p className="muted">
            The agent searches the provider&rsquo;s docs and changelogs, reads the key pages, then writes a guide in the same
            format as the library. Usually 1–3 minutes. {elapsed > 0 && <b>{elapsed}s</b>}
          </p>
          <ol className="trace">
            {steps.map((s, i) => (
              <li key={i}>
                <span className="t-icon">{s.icon}</span>
                <span className="t-text">
                  {s.text}
                  {s.sub && <span className="t-sub">{s.sub}</span>}
                </span>
                <span className="t-at">{s.at}s</span>
              </li>
            ))}
            {!error && (
              <li className="pending">
                <span className="spinner" /> working…
              </li>
            )}
          </ol>
          {error && (
            <div className="error">
              <b>Couldn&rsquo;t generate this guide.</b> {error}
            </div>
          )}
        </section>
      )}

      {guide && (
        <>
          <div className="agent-summary no-print">
            <b>Agent run:</b> {stats?.searches} searches, {stats?.fetches} pages read, {stats?.seconds}s.{" "}
            {report && report.downgradedNoSource + report.downgradedUnseenSource > 0 ? (
              <>
                <b>
                  {report.downgradedNoSource + report.downgradedUnseenSource} claim(s) auto-downgraded to ❓
                </b>{" "}
                for lacking a source the agent actually opened
                {report.removedUnseenUrls.length > 0 && <> ({report.removedUnseenUrls.length} unseen URL(s) removed)</>}.
              </>
            ) : guide.sources.length === 0 ? (
              <b>No pages could be read for this app, so every claim is marked ❓ uncertain.</b>
            ) : (
              <>Every cited URL was one the agent actually saw.</>
            )}
            <details>
              <summary>Show research trace</summary>
              <ol className="trace small">
                {steps.map((s, i) => (
                  <li key={i}>
                    <span className="t-icon">{s.icon}</span>
                    <span className="t-text">
                      {s.text}
                      {s.sub && <span className="t-sub">{s.sub}</span>}
                    </span>
                    <span className="t-at">{s.at}s</span>
                  </li>
                ))}
              </ol>
            </details>
          </div>
          <GuideView guide={guide} shareUrl={shareUrl} />
        </>
      )}
    </div>
  );
}
