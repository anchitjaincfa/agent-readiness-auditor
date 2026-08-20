import type { Metadata } from "next";
import Link from "next/link";
import styles from "./methodology.module.css";

export const metadata: Metadata = {
  title: "Methodology | Agent Readiness Auditor",
  description: "How the auditor collects evidence, calculates scores, and protects external stores.",
};

const checks = [
  ["01", "Comprehension", "Can a non-rendering agent recover identity, brand, description, offer, currency, stock, images, variants, specifications, and policies without guessing?"],
  ["02", "Transaction path", "Are product choice, quantity, cart action, fulfillment promise, and return path clear enough to support a decision? External paths are inferred; only our fixture is executed."],
  ["03", "Reachability", "Can bounded server retrieval reach useful HTML through safe redirects, and is meaningful content present before client JavaScript runs?"],
  ["04", "Trust & semantics", "Do visible claims, metadata, JSON-LD, canonical hints, and policy statements agree? Conflicts become findings rather than assumptions."],
] as const;

export default function MethodologyPage() {
  return (
    <main className={styles.page}>
      <nav className={styles.nav} aria-label="Methodology navigation"><Link href="/" className={styles.wordmark}>Agent Readiness Auditor</Link><Link href="/">Run an audit ↗</Link></nav>
      <header className={styles.hero}>
        <p className={styles.kicker}>Methodology / trust center</p><h1>Evidence first.<br />Confidence earned.</h1>
        <p className={styles.lede}>The auditor measures what a cautious shopping agent can observe from a public product page. It separates facts from inference, shows provenance, and refuses to turn a missing signal into a confident claim.</p>
        <div className={styles.jumps} aria-label="On this page"><a href="#checks">Checks</a><a href="#scores">Scores</a><a href="#safety">Safety</a><a href="#data">Data</a><a href="#limits">Limits</a></div>
      </header>

      <section id="checks" className={styles.section} aria-labelledby="checks-title">
        <div className={styles.intro}><p className={styles.kicker}>What we inspect</p><h2 id="checks-title">Four layers of readiness</h2><p>A headline score is never the whole result. Each finding names the signal, its source, why it matters, and what to change.</p></div>
        <ol className={styles.grid}>{checks.map(([n,title,body])=><li key={n}><span>{n}</span><h3>{title}</h3><p>{body}</p></li>)}</ol>
      </section>

      <section id="scores" className={styles.dark} aria-labelledby="scores-title">
        <div className={styles.intro}><p className={styles.kicker}>Scoring model</p><h2 id="scores-title">A weighted summary, not a certification</h2></div>
        <div className={styles.scoreLayout}>
          <div className={styles.formula} aria-label="High-level scoring formula"><span>observable weighted checks passed</span><hr/><span>total observable check weight</span><strong>× 100</strong></div>
          <div><p>Machine comprehension and transaction readiness are normalized to 0–100. High-impact facts carry more weight than presentation polish. Critical contradictions or unsafe reachability can cap a score.</p><p>The denominator uses checks the audit could observe. If retrieval times out or a traversal lacks evidence, the result is partial and a score may be withheld rather than treating unknown as failure. Rounding happens after aggregation.</p></div>
        </div>
        <aside className={styles.callout}><strong>Interpretation rule</strong><p>Compare scores only when coverage and execution qualifiers match. A score based on partial evidence is not equivalent to one from complete coverage.</p></aside>
      </section>

      <section id="safety" className={styles.section} aria-labelledby="safety-title">
        <div className={styles.intro}><p className={styles.kicker}>Safe collection</p><h2 id="safety-title">A deliberately small crawl surface</h2></div>
        <div className={styles.columns}><div><h3>External websites</h3><ul><li>Only a public URL supplied for an audit is considered.</li><li>Bounded GET or HEAD retrieval; no login and no target scripts executed.</li><li>DNS results and every redirect are checked against private, loopback, reserved, mapped, CGNAT, and link-local ranges.</li><li>Request count, bytes, redirect depth, concurrency, and total time are limited.</li><li>One page is sampled; this is not a site-wide crawl.</li></ul></div><div><h3>Actions and payment</h3><p>For an unverified external store, cart and checkout readiness are inferred from passive evidence. The auditor does not click purchase controls, submit forms, create accounts, reserve inventory, create orders, or send payment.</p><p>An executed result is possible only on the allowlisted Northstar fixture hosted by this deployment. Its cart endpoint validates one known line and returns deterministic JSON; nothing is stored and no payment rail exists.</p></div></div>
      </section>

      <section className={styles.provenance} aria-labelledby="provenance-title">
        <p className={styles.kicker}>Claim language</p><h2 id="provenance-title">Observed, inferred, executed</h2>
        <dl><div><dt>Observed</dt><dd>A value in retrieved HTML, structured data, response metadata, or a safe network observation, linked back to its source.</dd></div><div><dt>Inferred</dt><dd>A readiness judgment from passive signals. It is not proof that a live transaction would succeed.</dd></div><div><dt>Executed</dt><dd>A deterministic action against an endpoint owned by this deployment. Client input can never grant this label.</dd></div></dl>
        <p>Target-derived strings are untrusted and rendered as text. Retrieved markup is never inserted into the report.</p>
      </section>

      <section id="data" className={styles.section} aria-labelledby="data-title">
        <div className={styles.intro}><p className={styles.kicker}>Data handling</p><h2 id="data-title">Useful without a report database</h2></div>
        <div className={styles.columns}><div><h3>During an audit</h3><p>The URL is sent to the audit server, which retrieves the target and streams trace and result events to the browser. V1 has no accounts or application database for saved reports. Standard hosting and network logs may still process request metadata under the operator&apos;s platform settings.</p></div><div><h3>On your device</h3><p>Recent history and optional agency branding use browser-local storage. Capped share links may contain a self-contained report payload in the URL. Clear site data to remove local history, and never submit confidential URLs, credentials, or sensitive query parameters.</p></div></div>
      </section>

      <section id="limits" className={styles.limits} aria-labelledby="limits-title">
        <div><p className={styles.kicker}>Limitations</p><h2 id="limits-title">What this audit does not prove</h2></div>
        <div><ul><li>It samples one page, not a catalog or complete buying journey.</li><li>Client-rendered facts may be absent because v1 does not run a headless browser.</li><li>Personalization, geography, consent walls, bot controls, taxes, discounts, inventory races, and payment failures can differ.</li><li>Structured data can exist while being operationally wrong.</li><li>This is not an accessibility, SEO, legal, security, or standards-compliance certification.</li></ul><p>Accessibility is part of the product: semantic landmarks, keyboard operation, visible focus, understandable labels, contrast, print readability, and text alternatives are expected. Accessibility issues are product defects, not scoring noise.</p></div>
      </section>

      <section className={styles.pilot} aria-labelledby="pilot-title"><p className={styles.kicker}>Pilot responsibly</p><h2 id="pilot-title">Bring one representative product page.</h2><p>Start with the fixtures, then audit a public URL you are authorized to evaluate. Use the evidence and implementation tickets to frame a client review.</p><div><Link className={styles.primary} href="/#audit">Run a pilot audit</Link><Link className={styles.secondary} href="/fixtures/good">Inspect the reference fixture</Link></div></section>
      <footer className={styles.footer}><span>Evidence-first agent readiness</span><Link href="/">Home</Link></footer>
    </main>
  );
}
