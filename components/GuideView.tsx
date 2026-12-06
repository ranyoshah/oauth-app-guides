import { DIFFICULTY_LABELS, type Claim, type DifficultyLevel, type Evidence, type Guide } from "@/lib/types";
import { evidenceCounts } from "@/lib/evidence";
import ShareBar from "./ShareBar";

const EVIDENCE_META: Record<Evidence, { icon: string; label: string; title: string }> = {
  tested: { icon: "✅", label: "Tested", title: "We attempted this in the provider's console and saw it ourselves." },
  sourced: { icon: "📄", label: "Sourced", title: "Stated by the linked source(s)." },
  uncertain: { icon: "❓", label: "Uncertain", title: "Inferred, conflicting sources, or community-reported only." },
};

function domain(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}

export function EvidenceBadge({ e }: { e: Evidence }) {
  const m = EVIDENCE_META[e];
  return (
    <span className={`ev ev-${e}`} title={m.title}>
      {m.icon} {m.label}
    </span>
  );
}

function Sources({ urls }: { urls?: string[] }) {
  if (!urls?.length) return null;
  return (
    <>
      {urls.map((u) => (
        <a key={u} className="src" href={u} target="_blank" rel="noreferrer" title={u}>
          {domain(u)}
        </a>
      ))}
    </>
  );
}

function ClaimItem({ c }: { c: Claim }) {
  return (
    <li className="claim">
      <span>{c.text}</span>{" "}
      <span className="claim-meta">
        <EvidenceBadge e={c.evidence} />
        <Sources urls={c.sources} />
        {c.note && <span className="note">{c.note}</span>}
      </span>
    </li>
  );
}

export function DifficultyMeter({ level, compact = false }: { level: DifficultyLevel; compact?: boolean }) {
  return (
    <span className={`meter lvl-${level}`} aria-label={`Difficulty ${level} of 5: ${DIFFICULTY_LABELS[level]}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= level ? "dot on" : "dot"} />
      ))}
      {!compact && <span className="meter-label">{DIFFICULTY_LABELS[level]}</span>}
    </span>
  );
}

export default function GuideView({ guide: g, shareUrl }: { guide: Guide; shareUrl?: string }) {
  const counts = evidenceCounts(g);
  return (
    <article className="guide">
      <header className="guide-head">
        <div className="eyebrow">
          {g.category} ·{" "}
          {g.meta.origin === "agent" ? (
            <span className="pill pill-agent">AI-generated · not human-reviewed</span>
          ) : (
            <span className="pill pill-curated">Curated</span>
          )}{" "}
          · Last checked {g.meta.lastChecked}
        </div>
        <h1>{g.app}: OAuth app setup &amp; approval</h1>
        <p className="lede">{g.summary}</p>
      </header>

      <section className="facts">
        <div className="fact">
          <div className="fact-k">Difficulty</div>
          <div className="fact-v">
            <DifficultyMeter level={g.difficulty.level} />
          </div>
          <div className="fact-s">{g.difficulty.rationale}</div>
        </div>
        <div className="fact">
          <div className="fact-k">Your hands-on time</div>
          <div className="fact-v">{g.timeline.buildTime}</div>
        </div>
        <div className="fact">
          <div className="fact-k">Waiting on {g.app}</div>
          <div className="fact-v small">{g.timeline.approvalWait}</div>
        </div>
        <div className="fact fact-wide">
          <div className="fact-k">What works while you wait</div>
          <div className="fact-v small">{g.timeline.beforeApproval}</div>
        </div>
      </section>

      <div className="evbar">
        <span>
          <b>{counts.total}</b> claims:
        </span>
        <span className="ev ev-tested">✅ {counts.tested} tested</span>
        <span className="ev ev-sourced">📄 {counts.sourced} sourced</span>
        <span className="ev ev-uncertain">❓ {counts.uncertain} uncertain</span>
        <a href="/about#evidence" className="muted-link">
          What do these mean?
        </a>
      </div>

      <ShareBar guide={g} shareUrl={shareUrl} />

      {g.consoleUrl && (
        <p className="start-here">
          <b>Start here:</b>{" "}
          <a href={g.consoleUrl} target="_blank" rel="noreferrer">
            {g.consoleUrl}
          </a>
        </p>
      )}

      <section>
        <h2>Paths by use case</h2>
        <p className="hint">Difficulty depends on what your agent needs to do. Find your row.</p>
        <div className="table-wrap">
          <table className="variants">
            <thead>
              <tr>
                <th>Path</th>
                <th>When this applies</th>
                <th>Difficulty</th>
                <th>Wait</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {g.variants.map((v) => (
                <tr key={v.name}>
                  <td>
                    <b>{v.name}</b>
                  </td>
                  <td>{v.when}</td>
                  <td>
                    <DifficultyMeter level={v.level} />
                  </td>
                  <td>{v.wait}</td>
                  <td>
                    <EvidenceBadge e={v.evidence} />
                    <Sources urls={v.sources} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>What you need before you start</h2>
        <ul className="claims">
          {g.requirements.map((c, i) => (
            <ClaimItem key={i} c={c} />
          ))}
        </ul>
      </section>

      <section>
        <h2>Step by step</h2>
        <ol className="stages">
          {g.stages.map((s, i) => (
            <li key={i} className="stage">
              <div className="stage-head">
                <span className="stage-num">{i + 1}</span>
                <h3>{s.title}</h3>
                <span className={`owner owner-${s.owner.replace(/\W+/g, "")}`}>{s.owner}</span>
                <span className="duration">{s.duration}</span>
              </div>
              <ul className="claims">
                {s.steps.map((c, j) => (
                  <ClaimItem key={j} c={c} />
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>

      <section className="split">
        <div className="panel panel-agent">
          <h2>🤖 An agent can do</h2>
          <ul>
            {g.agentCan.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <div className="panel panel-you">
          <h2>🧑 You need to take over</h2>
          <ul>
            {g.youMust.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      </section>

      <section>
        <h2>Gotchas</h2>
        <ul className="claims">
          {g.gotchas.map((c, i) => (
            <ClaimItem key={i} c={c} />
          ))}
        </ul>
      </section>

      <section>
        <h2>If you get stuck</h2>
        <div className="blockers">
          {g.blockers.map((b, i) => (
            <div key={i} className="blocker">
              <div className="blocker-p">{b.problem}</div>
              <div className="blocker-f">{b.fix}</div>
              <div className="claim-meta">
                <EvidenceBadge e={b.evidence} />
                <Sources urls={b.sources} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {g.openQuestions.length > 0 && (
        <section>
          <h2>Still uncertain</h2>
          <ul className="open">
            {g.openQuestions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>Sources</h2>
        <ol className="sources">
          {g.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.title}
              </a>{" "}
              <span className="muted">{domain(s.url)}</span>
            </li>
          ))}
        </ol>
        {g.meta.searchSuggestionsHtml && (
          <div className="search-suggestions">
            <div className="muted">Google Search suggestions used for this guide</div>
            <iframe
              title="Google Search suggestions"
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              srcDoc={`<base target="_blank">${g.meta.searchSuggestionsHtml}`}
            />
          </div>
        )}
        {(g.meta.verificationNotes?.length ?? 0) > 0 && (
          <div className="vnotes">
            <h3>How this guide was checked</h3>
            <ul>
              {g.meta.verificationNotes!.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </article>
  );
}
