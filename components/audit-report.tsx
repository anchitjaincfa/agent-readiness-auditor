/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import {
  type CSSProperties,
  type ChangeEvent,
  useEffect,
  useMemo,
  useState,
} from "react";
import type {
  AuditResult,
  Finding,
  Severity,
} from "@/types/audit";
import {
  DEFAULT_BRAND,
  getAgencyBrand,
  saveAgencyBrand,
  sanitizeBrand,
  type AgencyBrand,
} from "@/lib/storage/audit-history";
import {
  encodeSharePayload,
  MAX_SHARE_PAYLOAD_CHARS,
} from "@/lib/share/report-payload";

type EvidenceFilter = "all" | "cited" | "uncited";
type EffortFilter = "all" | "XS" | "S" | "M" | "L";

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

function safeRescanUrl(value: string): string | null {
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function statusGlyph(status: string): string {
  if (status === "pass" || status === "complete") return "✓";
  if (status === "fail" || status === "blocked") return "×";
  if (status === "warn" || status === "partial") return "!";
  return "·";
}

function verdictTone(result: AuditResult): string {
  if (result.status === "complete" && !result.findings.some((finding) => ["critical", "high"].includes(finding.severity))) return "strong";
  if (result.status === "blocked" || result.status === "failed") return "blocked";
  return "mixed";
}

function formatValue(value: string | number | boolean | null): string {
  if (value === null) return "Not recovered";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function AgencyControls({
  brand,
  onChange,
}: {
  brand: AgencyBrand;
  onChange: (brand: AgencyBrand) => void;
}) {
  const [draft, setDraft] = useState(brand);
  const [note, setNote] = useState("");


  function update(field: keyof AgencyBrand) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      setDraft((current) => ({ ...current, [field]: event.target.value }));
      setNote("");
    };
  }

  function save() {
    const safe = saveAgencyBrand(draft);
    setDraft(safe);
    onChange(safe);
    setNote(
      draft.logoUrl && !safe.logoUrl
        ? "Saved without the logo: use a valid HTTPS image URL."
        : "Saved in this browser only.",
    );
  }

  return (
    <details className="brand-controls screen-only">
      <summary>Agency branding</summary>
      <div className="brand-controls__body">
        <p>Local to this browser. Never included in shared report links.</p>
        <label>Agency name<input value={draft.name} maxLength={60} onChange={update("name")} placeholder="Your agency" /></label>
        <label>Accent color<input type="color" value={draft.accent} onChange={update("accent")} /></label>
        <label>Logo URL<input type="url" value={draft.logoUrl} maxLength={500} onChange={update("logoUrl")} placeholder="https://…" /></label>
        <button className="button button--small button--primary" type="button" onClick={save}>Apply to report</button>
        {note && <span className="field-note" role="status">{note}</span>}
      </div>
    </details>
  );
}

function ImpactCalculator() {
  const [visits, setVisits] = useState("");
  const [conversion, setConversion] = useState("");
  const [orderValue, setOrderValue] = useState("");
  const [uplift, setUplift] = useState("");

  const estimate = useMemo(() => {
    const values = [visits, conversion, orderValue, uplift].map(Number);
    if (values.some((value) => !Number.isFinite(value) || value <= 0)) return null;
    const [monthlyVisits, conversionPercent, averageOrder, upliftPercent] = values;
    if (conversionPercent > 100 || upliftPercent > 100) return null;
    return monthlyVisits * (conversionPercent / 100) * averageOrder * (upliftPercent / 100);
  }, [conversion, orderValue, uplift, visits]);

  return (
    <section className="report-section impact-card page-break-before" aria-labelledby="impact-title">
      <div className="report-section__heading">
        <div>
          <p className="section-kicker">Scenario model</p>
          <h2 id="impact-title">Input-gated impact calculator</h2>
        </div>
        <span className="model-chip">Your assumptions</span>
      </div>
      <div className="impact-fields">
        <label>Monthly agent-attributable visits<input type="number" min="0" inputMode="decimal" value={visits} onChange={(event) => setVisits(event.target.value)} placeholder="Enter visits" /></label>
        <label>Current conversion rate (%)<input type="number" min="0" max="100" step="0.01" inputMode="decimal" value={conversion} onChange={(event) => setConversion(event.target.value)} placeholder="Enter rate" /></label>
        <label>Average order value ($)<input type="number" min="0" step="0.01" inputMode="decimal" value={orderValue} onChange={(event) => setOrderValue(event.target.value)} placeholder="Enter AOV" /></label>
        <label>Modeled relative uplift (%)<input type="number" min="0" max="100" step="0.1" inputMode="decimal" value={uplift} onChange={(event) => setUplift(event.target.value)} placeholder="Enter uplift" /></label>
      </div>
      <div className="impact-output" aria-live="polite">
        <span>Modeled monthly incremental revenue</span>
        <strong>{estimate === null ? "Add valid assumptions to model impact" : estimate.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 })}</strong>
      </div>
      <p className="calculator-caveat">
        Scenario only—not a forecast or guarantee. This arithmetic uses your traffic, conversion, order value, and relative uplift assumptions. AgentLens does not attribute causality, validate analytics, or predict demand.
      </p>
    </section>
  );
}

function FindingCard({
  finding,
  evidence,
}: {
  finding: Finding;
  evidence: AuditResult["evidence"];
}) {
  const cited = evidence.filter((item) => finding.evidenceIds.includes(item.id));
  return (
    <article className={`finding-card finding-card--${finding.severity}`}>
      <div className="finding-card__rail">
        <span className="severity-label">{finding.severity}</span>
        <span>{finding.classification}</span>
      </div>
      <div className="finding-card__body">
        <h3>{finding.title}</h3>
        <p>{finding.summary}</p>
        <dl className="finding-details">
          <div><dt>Why it matters</dt><dd>{finding.whyItMatters}</dd></div>
          <div><dt>Recommendation</dt><dd>{finding.recommendation}</dd></div>
        </dl>
        {cited.length > 0 ? (
          <details className="finding-evidence">
            <summary>{cited.length} evidence citation{cited.length === 1 ? "" : "s"}</summary>
            {cited.map((item) => (
              <blockquote key={item.id}>
                <p>{item.excerpt}</p>
                <cite>{item.source} · {item.url}</cite>
              </blockquote>
            ))}
          </details>
        ) : (
          <p className="uncited-note">No direct evidence citation was attached to this finding.</p>
        )}
      </div>
      <aside className="ticket">
        <span className="ticket__size">{finding.ticket.size}</span>
        <strong>{finding.ticket.hours}</strong>
        <p>{finding.ticket.scope}</p>
        <span className="ticket__agents">{finding.affectedAgents.length} agent journey{finding.affectedAgents.length === 1 ? "" : "s"}</span>
      </aside>
    </article>
  );
}

export function AuditReport({
  result,
  shared,
}: {
  result: AuditResult;
  shared: boolean;
}) {
  const [brand, setBrand] = useState<AgencyBrand>(DEFAULT_BRAND);
  const [brandLoaded, setBrandLoaded] = useState(false);
  const [severity, setSeverity] = useState<Severity | "all">("all");
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceFilter>("all");
  const [effort, setEffort] = useState<EffortFilter>("all");
  const [copyStatus, setCopyStatus] = useState("");
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);

  useEffect(() => {
    const loadBrand = window.setTimeout(() => {
      try {
        setBrand(getAgencyBrand());
      } finally {
        setBrandLoaded(true);
      }
    }, 0);
    return () => window.clearTimeout(loadBrand);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void encodeSharePayload(result)
      .then((encoded) => {
        if (!cancelled) {
          setShareToken(encoded.value);
          setShareError(encoded.error);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setShareToken(null);
          setShareError("A safe self-contained share link could not be prepared.");
        }
      });
    return () => { cancelled = true; };
  }, [result]);

  const evidenceById = useMemo(
    () => new Map(result.evidence.map((item) => [item.id, item])),
    [result.evidence],
  );

  const filteredFindings = result.findings.filter((finding) => {
    if (severity !== "all" && finding.severity !== severity) return false;
    if (effort !== "all" && finding.ticket.size !== effort) return false;
    if (evidenceFilter === "cited" && finding.evidenceIds.length === 0) return false;
    if (evidenceFilter === "uncited" && finding.evidenceIds.length > 0) return false;
    return true;
  });

  const codeFinding =
    result.findings.find((finding) => finding.fix?.language === "json") ||
    result.findings.find((finding) => finding.fix);
  const safeTarget = safeRescanUrl(result.target.submittedUrl);
  const executionLabel = result.execution.qualifier === "executed"
    ? shared ? "Executed result · shared provenance" : "Executed on owned fixture"
    : "Inferred from read-only evidence";
  const summary = `${result.target.hostname} received ${result.scores.map((score) => `${score.label}: ${score.value ?? "not scored"}/100`).join(" and ")}. ${result.verdict} ${result.findings.length} implementation finding${result.findings.length === 1 ? "" : "s"} were identified. Coverage: ${result.coverage.completedChecks} of ${result.coverage.plannedChecks} planned checks; confidence ${result.coverage.confidence}. ${executionLabel}.`;

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(`${label} copied.`);
    } catch {
      setCopyStatus("Clipboard access was blocked by this browser.");
    }
  }

  const brandStyle = {
    "--agency-accent": sanitizeBrand(brand).accent,
  } as CSSProperties;

  return (
    <article className="report-frame" style={brandStyle}>
      {shared && (
        <div className="shared-banner screen-only">
          <strong>Self-contained shared report</strong>
          <span>Validated locally. No scan was launched and no server report ID was used.</span>
        </div>
      )}
      <div className="report-utility screen-only">
        <Link className="back-link" href="/">← This device history</Link>
        <div className="report-actions">
          {brandLoaded ? (
            <AgencyControls brand={brand} onChange={setBrand} />
          ) : (
            <span className="share-unavailable">Branding loading…</span>
          )}
          <button className="button button--small button--outline" type="button" onClick={() => window.print()}>Print / Save PDF</button>
          {shareToken ? (
            <button
              className="button button--small button--outline"
              type="button"
              onClick={() => void copy(`${window.location.origin}/report#share=${shareToken}`, "Safe share link")}
            >
              Copy share link
            </button>
          ) : (
            <span className="share-unavailable" title={shareError || "Checking safe share size"}>
              Share {shareError ? "unavailable" : "checking…"}
            </span>
          )}
          {safeTarget && !shared && (
            <Link className="button button--small button--primary" href={`/scan?url=${encodeURIComponent(safeTarget)}`}>Rescan</Link>
          )}
        </div>
      </div>
      {copyStatus && <p className="copy-status screen-only" role="status">{copyStatus}</p>}
      {shareError && (
        <p className="share-explanation screen-only">
          {shareError} Share is offered only when the compressed encoded payload stays at or below {MAX_SHARE_PAYLOAD_CHARS.toLocaleString()} characters.
        </p>
      )}

      <header className="report-hero">
        <div className="report-branding">
          {brand.logoUrl && <img src={brand.logoUrl} alt="" referrerPolicy="no-referrer" />}
          <span>{brand.name || "AgentLens diagnostic"}</span>
        </div>
        <div className="report-hero__meta">
          <span className={`verdict-dot verdict-dot--${verdictTone(result)}`} />
          <span>{result.status}</span>
          <time dateTime={result.createdAt}>{new Date(result.createdAt).toLocaleString()}</time>
        </div>
        <p className="eyebrow"><span>Report</span> {result.target.platform} · {result.target.hostname}</p>
        <h1>{result.verdict}</h1>
        <div className={`execution-badge execution-badge--${result.execution.qualifier}`}>
          <strong>{executionLabel}</strong>
          <span>{result.execution.statement}</span>
        </div>
      </header>

      <section className="score-grid" aria-label="Agent-readiness scores">
        {result.scores.map((score) => (
          <article className="score-card" key={score.id}>
            <div className="score-card__top">
              <div>
                <span className="section-kicker">{score.id.replaceAll("-", " ")}</span>
                <h2>{score.label}</h2>
              </div>
              <p className="score-number">{score.value ?? "—"}<small>/100</small></p>
            </div>
            <div className="score-meter" aria-hidden="true"><span style={{ width: `${score.value ?? 0}%` }} /></div>
            <div className="score-components">
              {score.components.map((component) => (
                <details key={component.id}>
                  <summary>
                    <span className={`status-glyph status-glyph--${component.status}`}>{statusGlyph(component.status)}</span>
                    <strong>{component.label}</strong>
                    <span>{component.points}/{component.maxPoints}</span>
                  </summary>
                  <p>{component.explanation}</p>
                </details>
              ))}
              {score.components.length === 0 && <p className="empty-state">No component-level score detail was returned.</p>}
            </div>
          </article>
        ))}
      </section>

      <section className="report-section" aria-labelledby="facts-title">
        <div className="report-section__heading">
          <div><p className="section-kicker">Recovered facts</p><h2 id="facts-title">What an agent can see</h2></div>
          <span className="count-chip">{result.fields.filter((field) => field.present).length}/{result.fields.length} present</span>
        </div>
        <div className="facts-table" role="table" aria-label="Recovered facts and provenance">
          <div className="facts-row facts-row--head" role="row"><span role="columnheader">Field</span><span role="columnheader">Value</span><span role="columnheader">Visibility</span><span role="columnheader">Provenance</span></div>
          {result.fields.map((field) => {
            const citations = field.evidenceIds.map((id) => evidenceById.get(id))
              .filter((item): item is AuditResult["evidence"][number] => item !== undefined);
            return (
              <div className={`facts-row ${field.present ? "" : "facts-row--missing"}`} role="row" key={field.key}>
                <strong role="cell">{field.label}</strong>
                <span role="cell">{formatValue(field.value)}</span>
                <span role="cell"><i className={`confidence confidence--${field.confidence}`} />{field.visibility}</span>
                <span role="cell">
                  {citations.length > 0
                    ? citations.map((item) => item && <small key={item.id}>{item.source}{item.selector ? ` · ${item.selector}` : ""}</small>)
                    : <small>No cited surface</small>}
                </span>
              </div>
            );
          })}
          {result.fields.length === 0 && <p className="empty-state">No extractable fields were returned for this target.</p>}
        </div>
      </section>

      <section className="report-section page-break-before" aria-labelledby="journeys-title">
        <div className="report-section__heading">
          <div><p className="section-kicker">Agent journeys</p><h2 id="journeys-title">Can intent become action?</h2></div>
          <span className="count-chip">{result.journeys.length} tested</span>
        </div>
        <div className="journey-grid">
          {result.journeys.map((journey, journeyIndex) => (
            <article className={`journey-card journey-card--${journey.status}`} key={journey.id}>
              <div className="journey-card__top">
                <span>0{journeyIndex + 1}</span>
                <span className="journey-status">{statusGlyph(journey.status)} {journey.status}</span>
              </div>
              <h3>{journey.label}</h3>
              <p className="journey-intent">{journey.intent}</p>
              <ol className="journey-steps">
                {journey.steps.map((step) => (
                  <li key={step.id}>
                    <span className={`status-glyph status-glyph--${step.status}`}>{statusGlyph(step.status)}</span>
                    <div><strong>{step.label}</strong><p>{step.observation}</p></div>
                  </li>
                ))}
              </ol>
              <p className="journey-verdict">{journey.verdict}</p>
            </article>
          ))}
          {result.journeys.length === 0 && <p className="empty-state">No journey traces were returned.</p>}
        </div>
      </section>

      <section className="report-section page-break-before" aria-labelledby="findings-title">
        <div className="report-section__heading">
          <div><p className="section-kicker">Implementation queue</p><h2 id="findings-title">Findings turned into tickets</h2></div>
          <span className="count-chip">{filteredFindings.length}/{result.findings.length} shown</span>
        </div>
        <div className="finding-filters screen-only" aria-label="Filter findings">
          <label>Severity<select value={severity} onChange={(event) => setSeverity(event.target.value as Severity | "all")}><option value="all">All severities</option>{SEVERITIES.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
          <label>Evidence<select value={evidenceFilter} onChange={(event) => setEvidenceFilter(event.target.value as EvidenceFilter)}><option value="all">All evidence states</option><option value="cited">With citations</option><option value="uncited">Without citations</option></select></label>
          <label>Effort<select value={effort} onChange={(event) => setEffort(event.target.value as EffortFilter)}><option value="all">All effort sizes</option>{(["XS", "S", "M", "L"] as const).map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
          <button type="button" className="text-button" onClick={() => { setSeverity("all"); setEvidenceFilter("all"); setEffort("all"); }}>Reset</button>
        </div>
        <div className="findings-list">
          {filteredFindings.map((finding) => <FindingCard key={finding.id} finding={finding} evidence={result.evidence} />)}
          {filteredFindings.length === 0 && <div className="empty-state">No findings match these filters. Reset the filters to restore the implementation queue.</div>}
        </div>
      </section>

      <section className="report-section repair-card" aria-labelledby="repair-title">
        <div className="report-section__heading">
          <div><p className="section-kicker">Minimal repair</p><h2 id="repair-title">{codeFinding?.fix?.title || "No code repair returned"}</h2></div>
          {codeFinding?.fix && <button className="button button--small button--outline screen-only" type="button" onClick={() => void copy(codeFinding.fix?.code || "", "Repair code")}>Copy code</button>}
        </div>
        {codeFinding?.fix ? (
          <>
            <div className="diff-labels"><span>Proposed {codeFinding.fix.operation}</span><span>{codeFinding.fix.language}</span></div>
            <pre><code>{codeFinding.fix.code.split("\n").map((line) => `+ ${line}`).join("\n")}</code></pre>
            <p>Review against the storefront’s templates and source of truth before deployment. This snippet is not applied automatically.</p>
          </>
        ) : (
          <div className="empty-state">The audit did not return a minimal code fix. Use the recommendation and ticket scope above for implementation planning.</div>
        )}
      </section>

      <ImpactCalculator />

      <section className="report-section client-summary" aria-labelledby="summary-title">
        <div>
          <p className="section-kicker">Client-ready</p>
          <h2 id="summary-title">Plain-language summary</h2>
          <p>{summary}</p>
        </div>
        <button className="button button--outline screen-only" type="button" onClick={() => void copy(summary, "Client summary")}>Copy summary</button>
      </section>

      <section className="limitations-card page-break-before" aria-labelledby="limits-title">
        <p className="eyebrow"><span>Always visible</span> Audit boundary</p>
        <h2 id="limits-title">What we did not test</h2>
        <ul>
          {result.limitations.statements.map((statement, index) => <li key={`limit-${index}`}>{statement}</li>)}
          {result.coverage.skippedChecks.map((check) => <li key={check.id}><strong>{check.id}:</strong> {check.reason}</li>)}
          {result.limitations.statements.length === 0 && result.coverage.skippedChecks.length === 0 && (
            <li>No additional limitations were returned. This remains a bounded snapshot, not a guarantee of agent traffic, ranking, conversion, accessibility, security, or production checkout behavior.</li>
          )}
        </ul>
        <div className="coverage-line">
          <span>Coverage {result.coverage.completedChecks}/{result.coverage.plannedChecks}</span>
          <span>Confidence {result.coverage.confidence}</span>
          <span>{executionLabel}</span>
        </div>
      </section>

      <footer className="report-footer">
        <div>
          {brand.name && <strong>Prepared for client review by {brand.name}</strong>}
          <span>Powered by AgentLens</span>
        </div>
        <div>
          <span>Schema {result.schemaVersion}</span>
          <span>{result.target.hostname}</span>
          <time dateTime={result.createdAt}>{new Date(result.createdAt).toLocaleDateString()}</time>
        </div>
      </footer>
    </article>
  );
}
