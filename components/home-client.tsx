"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getAuditHistory,
  removeStoredAudit,
  type StoredAudit,
} from "@/lib/storage/audit-history";

function normalizedPublicUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      !parsed.hostname
    ) {
      return null;
    }
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return null;
  }
}

function ScoreMini({ item }: { item: StoredAudit }) {
  return (
    <div className="history-scores" aria-label="Audit scores">
      {item.result.scores.map((score) => (
        <span key={score.id}>
          {score.value === null ? "—" : score.value}
          <small>{score.id === "machine-comprehension" ? "MC" : "TR"}</small>
        </span>
      ))}
    </div>
  );
}

export function HomeClient() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState<StoredAudit[]>([]);
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    const loadHistory = window.setTimeout(() => {
      setHistory(getAuditHistory());
    }, 0);
    return () => window.clearTimeout(loadHistory);
  }, []);

  const canCompare = selected.length === 2;
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizedPublicUrl(url);
    if (!normalized) {
      setError("Enter a public http or https storefront URL.");
      return;
    }
    setError("");
    router.push(`/scan?url=${encodeURIComponent(normalized)}`);
  }

  function toggleCompare(localId: string) {
    setSelected((current) => {
      if (current.includes(localId)) return current.filter((id) => id !== localId);
      return current.length >= 2 ? [current[1], localId] : [...current, localId];
    });
  }

  function remove(localId: string) {
    removeStoredAudit(localId);
    setHistory(getAuditHistory());
    setSelected((current) => current.filter((id) => id !== localId));
  }

  return (
    <>
      <section className="hero" id="audit">
        <div className="hero__grid">
          <div className="hero__copy">
            <p className="eyebrow"><span>01</span> Evidence, not vibes</p>
            <h1>See your storefront through an agent’s eyes.</h1>
            <p className="hero__lede">
              AgentLens shows ecommerce agencies exactly what AI shopping agents
              can understand, trust, and act on—then turns every gap into an
              implementation-ready ticket.
            </p>
            <div className="trust-row" aria-label="Product principles">
              <span>Read-only</span>
              <span>Evidence-linked</span>
              <span>Agency-ready</span>
            </div>
          </div>
          <div className="audit-entry">
            <div className="audit-entry__header">
              <span>Quick diagnostic</span>
              <span className="status-dot">Live</span>
            </div>
            <form onSubmit={submit} noValidate>
              <label htmlFor="storefront-url">Storefront URL</label>
              <div className="url-field">
                <span aria-hidden="true">https://</span>
                <input
                  id="storefront-url"
                  name="url"
                  type="text"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="your-client-store.com"
                  aria-describedby={error ? "url-error" : "url-help"}
                  aria-invalid={Boolean(error)}
                />
              </div>
              <p id={error ? "url-error" : "url-help"} className={error ? "form-error" : "field-note"}>
                {error || "Public product or collection pages work best. No login required."}
              </p>
              <button className="button button--primary button--wide" type="submit">
                Run the diagnostic <span aria-hidden="true">↗</span>
              </button>
            </form>
            <div className="demo-divider"><span>or inspect a controlled demo</span></div>
            <div className="demo-actions">
              <Link className="demo-card demo-card--good" href="/scan?demo=good">
                <span className="demo-card__status">Ready</span>
                <strong>Northstar Goods</strong>
                <small>Healthy evidence trail</small>
                <span aria-hidden="true">→</span>
              </Link>
              <Link className="demo-card demo-card--broken" href="/scan?demo=broken">
                <span className="demo-card__status">Broken</span>
                <strong>Fogline Supply</strong>
                <small>Missing agent signals</small>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </div>
        <div className="hero__ticker" aria-hidden="true">
          <span>PRODUCT SEMANTICS</span><i />
          <span>TRANSACTION READINESS</span><i />
          <span>AGENT JOURNEYS</span><i />
          <span>PROVENANCE</span>
        </div>
      </section>

      <section className="section section--how" id="how-it-works">
        <div className="section-heading">
          <p className="eyebrow"><span>02</span> The diagnostic</p>
          <h2>From storefront to scoped work in one pass.</h2>
          <p>Designed for the moment between “something feels off” and a credible client recommendation.</p>
        </div>
        <ol className="process-grid">
          <li>
            <span className="step-number">01</span>
            <div className="process-icon" aria-hidden="true">⌁</div>
            <h3>Observe</h3>
            <p>Read the same machine-facing surfaces an agent encounters—without mutating the store.</p>
          </li>
          <li>
            <span className="step-number">02</span>
            <div className="process-icon" aria-hidden="true">◫</div>
            <h3>Trace</h3>
            <p>Recover product facts and test three intent-led journeys against cited evidence.</p>
          </li>
          <li>
            <span className="step-number">03</span>
            <div className="process-icon" aria-hidden="true">↗</div>
            <h3>Ship</h3>
            <p>Hand engineering prioritized tickets, effort ranges, and minimal repair code.</p>
          </li>
        </ol>
      </section>

      <section className="section proof-section">
        <div className="proof-panel">
          <div className="proof-panel__copy">
            <p className="eyebrow"><span>03</span> Proof chain</p>
            <h2>Every claim earns a citation.</h2>
            <p>
              A score without provenance is just decoration. AgentLens links
              recovered facts, journey decisions, and repair tickets back to the
              exact surface observed.
            </p>
            <Link className="text-link" href="/methodology">Read the public methodology <span>→</span></Link>
          </div>
          <div className="proof-trace" aria-label="Example evidence chain">
            <div><span className="trace-status trace-status--pass">Pass</span><strong>Product identity recovered</strong><small>JSON-LD · Product.name</small></div>
            <div><span className="trace-status trace-status--warn">Warn</span><strong>Shipping terms ambiguous</strong><small>HTML · policy copy</small></div>
            <div><span className="trace-status trace-status--fail">Fail</span><strong>Variant availability missing</strong><small>No machine-readable evidence</small></div>
          </div>
        </div>
        <div className="principles-grid">
          <article><span>01</span><h3>Read-only by default</h3><p>External storefronts are observed, never transacted against.</p></article>
          <article><span>02</span><h3>Execution is explicit</h3><p>Controlled fixtures are labeled executed; customer sites remain inferred.</p></article>
          <article><span>03</span><h3>Limits stay visible</h3><p>Skipped and untested checks remain part of every report and printout.</p></article>
        </div>
      </section>

      {history.length > 0 && (
        <section className="section history-section" aria-labelledby="history-title">
          <div className="section-heading section-heading--row">
            <div>
              <p className="eyebrow"><span>04</span> This device</p>
              <h2 id="history-title">Recent diagnostics</h2>
              <p>Stored only in this browser. Select two reports to compare.</p>
            </div>
            <button
              className="button button--outline"
              type="button"
              disabled={!canCompare}
              onClick={() =>
                router.push(`/report?compare=${encodeURIComponent(selected.join(","))}`)
              }
            >
              Compare selected
            </button>
          </div>
          <div className="history-list">
            {history.map((item) => (
              <article className="history-item" key={item.localId}>
                <label className="check-control">
                  <input
                    type="checkbox"
                    checked={selectedSet.has(item.localId)}
                    onChange={() => toggleCompare(item.localId)}
                    aria-label={`Select ${item.result.target.hostname} for comparison`}
                  />
                  <span />
                </label>
                <div className="history-item__main">
                  <strong>{item.result.target.hostname}</strong>
                  <span>{new Date(item.savedAt).toLocaleString()}</span>
                </div>
                <ScoreMini item={item} />
                <Link className="text-link" href={`/report?id=${encodeURIComponent(item.localId)}`}>
                  Reopen
                </Link>
                <button className="icon-button" type="button" onClick={() => remove(item.localId)} aria-label={`Remove ${item.result.target.hostname} from this device`}>×</button>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="section pricing-section" id="pricing">
        <div className="section-heading">
          <p className="eyebrow"><span>05</span> Transparent pricing</p>
          <h2>Start with proof. Scale when it earns the work.</h2>
        </div>
        <div className="pricing-grid">
          <article>
            <p className="plan-label">Diagnostic</p>
            <p className="price">$0 <small>/ store</small></p>
            <h3>Find the evidence gaps.</h3>
            <ul><li>Two decomposable scores</li><li>Three agent journeys</li><li>Prioritized repair tickets</li><li>Browser-local report history</li></ul>
            <a className="button button--outline button--wide" href="#audit">Run free diagnostic</a>
          </article>
          <article className="pricing-card--accent">
            <p className="plan-label">Agency pilot</p>
            <p className="price">$349 <small>/ pilot</small></p>
            <h3>Turn a finding into client work.</h3>
            <ul><li>Five storefront diagnostics</li><li>Branded, PDF-ready reports</li><li>Implementation scope review</li><li>Priority methodology feedback</li></ul>
            <a className="button button--ink button--wide" href="mailto:hello@agentlens.dev?subject=AgentLens%20agency%20pilot">Join pilot waitlist</a>
          </article>
          <article>
            <p className="plan-label">Implementation</p>
            <p className="price">$2,500 <small>/ from</small></p>
            <h3>Ship the repair plan.</h3>
            <ul><li>Structured-data remediation</li><li>Feed and policy alignment</li><li>Acceptance criteria</li><li>Post-implementation rescan</li></ul>
            <a className="button button--outline button--wide" href="mailto:hello@agentlens.dev?subject=AgentLens%20implementation">Scope implementation</a>
          </article>
        </div>
      </section>

      <section className="section faq-section">
        <div className="section-heading">
          <p className="eyebrow"><span>06</span> Questions, answered</p>
          <h2>Built for defensible client conversations.</h2>
        </div>
        <div className="faq-list">
          <details><summary>Does AgentLens place test orders?</summary><p>No. Customer storefront audits are read-only and transaction readiness is inferred from evidence. Only allowlisted AgentLens fixtures can run a simulated cart journey, and those reports are explicitly labeled executed.</p></details>
          <details><summary>Is this another SEO score?</summary><p>No. The diagnostic focuses on whether shopping agents can recover facts, establish trust, and progress through task-specific journeys. Traditional search visibility can help, but it is not the score.</p></details>
          <details><summary>Can I put my agency name on the report?</summary><p>Yes. Agency name, accent color, and an HTTPS logo URL can be saved in your browser. Branding never leaves this device or enters shared report payloads. “Powered by AgentLens” remains visible.</p></details>
          <details><summary>What happens to client URLs and reports?</summary><p>Reports and comparison history are stored in this browser only. Self-contained share links are optional, schema-validated, and capped at a strict 6 KB encoded payload. There are no server-side report IDs.</p></details>
          <details><summary>Can the score guarantee agent sales?</summary><p>No. It is a bounded technical diagnostic, not a revenue guarantee. Every report keeps coverage, limitations, and untested areas visible so clients can judge the evidence honestly.</p></details>
        </div>
      </section>
    </>
  );
}
