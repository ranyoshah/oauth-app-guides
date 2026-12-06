import Link from "next/link";
import { CURATED } from "@/lib/guides";
import { evidenceCounts } from "@/lib/evidence";
import { DifficultyMeter } from "@/components/GuideView";
import LookupForm from "@/components/LookupForm";

export default function Home() {
  return (
    <div className="home">
      <section className="hero">
        <h1>Will getting OAuth approved for this app take an hour, or a quarter?</h1>
        <p>
          Before your agent's users can connect an app, you may need your own OAuth app registered and approved by the
          provider. Look up an app to see how hard it is, how long you'll wait, what works in the meantime, and exactly
          what to do next.
        </p>
        <LookupForm autoFocus />
      </section>

      <section>
        <div className="section-head">
          <h2>Library</h2>
          <span className="muted">Ordered from easiest to hardest</span>
        </div>
        <div className="cards">
          {CURATED.map((g) => {
            const c = evidenceCounts(g);
            return (
              <Link key={g.slug} href={`/guides/${g.slug}`} className="card">
                <div className="card-top">
                  <h3>{g.app}</h3>
                  <DifficultyMeter level={g.difficulty.level} />
                </div>
                <dl>
                  <dt>Hands-on</dt>
                  <dd>{g.timeline.buildTime}</dd>
                  <dt>Wait</dt>
                  <dd>{g.timeline.approvalWait.split(".")[0]}</dd>
                </dl>
                <p className="card-sum">{g.timeline.beforeApproval}</p>
                <div className="card-ev">
                  ✅ {c.tested} · 📄 {c.sourced} · ❓ {c.uncertain}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="explain">
        <div>
          <h3>Difficulty depends on what your agent does</h3>
          <p>
            &ldquo;How hard is Gmail?&rdquo; has no single answer: sending mail is a ~10-day review, reading mail adds an annual
            paid security assessment. Every guide breaks this down into <b>paths by use case</b>.
          </p>
        </div>
        <div>
          <h3>You&rsquo;re usually not blocked</h3>
          <p>
            Most providers let you build while you wait: test users, install caps, dev mode. Each guide says exactly what
            works <b>before approval</b>.
          </p>
        </div>
        <div>
          <h3>Every claim shows its evidence</h3>
          <p>
            ✅ tested in the provider&rsquo;s console · 📄 backed by a linked source · ❓ uncertain or conflicting. The live agent
            can&rsquo;t cite pages it never opened.
          </p>
        </div>
      </section>
    </div>
  );
}
