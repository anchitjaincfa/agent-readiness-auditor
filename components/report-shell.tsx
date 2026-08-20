"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { AuditResult } from "@/types/audit";
import { AuditReport } from "@/components/audit-report";
import {
  getStoredAudit,
  type StoredAudit,
} from "@/lib/storage/audit-history";
import { decodeSharePayload } from "@/lib/share/report-payload";

type ShellState =
  | { kind: "loading" }
  | { kind: "report"; result: AuditResult; shared: boolean }
  | { kind: "compare"; reports: [StoredAudit, StoredAudit] }
  | { kind: "error"; message: string };

function ReportCompare({ reports }: { reports: [StoredAudit, StoredAudit] }) {
  const [left, right] = reports;
  const scoreIds = Array.from(new Set([
    ...left.result.scores.map((score) => score.id),
    ...right.result.scores.map((score) => score.id),
  ]));

  return (
    <section className="compare-shell" aria-labelledby="compare-title">
      <div className="report-utility">
        <Link className="back-link" href="/">← This device history</Link>
        <span className="local-only-chip">Stored on this device</span>
      </div>
      <div className="compare-heading">
        <p className="eyebrow"><span>Compare</span> Two saved diagnostics</p>
        <h1 id="compare-title">Evidence posture, side by side.</h1>
        <p>Comparison uses reports already stored in this browser. It does not rescan either storefront.</p>
      </div>
      <div className="compare-grid compare-grid--names">
        {[left, right].map((item) => (
          <article key={item.localId}>
            <span>{item.result.target.platform}</span>
            <h2>{item.result.target.hostname}</h2>
            <time dateTime={item.result.createdAt}>{new Date(item.result.createdAt).toLocaleString()}</time>
            <p>{item.result.verdict}</p>
          </article>
        ))}
      </div>
      <section className="compare-section" aria-labelledby="compare-scores">
        <h2 id="compare-scores">Scores</h2>
        {scoreIds.map((id) => (
          <div className="compare-row" key={id}>
            <strong>{id === "machine-comprehension" ? "Machine comprehension" : "Transaction readiness"}</strong>
            {[left, right].map((item) => {
              const score = item.result.scores.find((candidate) => candidate.id === id);
              return <span key={item.localId}>{score?.value ?? "—"}<small>/100</small></span>;
            })}
          </div>
        ))}
      </section>
      <section className="compare-section" aria-labelledby="compare-findings">
        <h2 id="compare-findings">Finding load</h2>
        {(["critical", "high", "medium", "low"] as const).map((severity) => (
          <div className="compare-row" key={severity}>
            <strong>{severity}</strong>
            {[left, right].map((item) => (
              <span key={item.localId}>
                {item.result.findings.filter((finding) => finding.severity === severity).length}
              </span>
            ))}
          </div>
        ))}
      </section>
      <div className="compare-grid compare-grid--actions">
        {[left, right].map((item) => (
          <Link className="button button--primary" href={`/report?id=${encodeURIComponent(item.localId)}`} key={item.localId}>
            Open {item.result.target.hostname}
          </Link>
        ))}
      </div>
      <div className="limitations-card">
        <p className="eyebrow"><span>Important</span> Comparison boundary</p>
        <h2>What this comparison does not test</h2>
        <p>It compares two saved snapshots only. Differences may reflect target, platform, time, coverage, or execution mode—not the impact of a specific implementation.</p>
      </div>
    </section>
  );
}

export function ReportShell({
  localId,
  share,
  compare,
}: {
  localId: string;
  share: string;
  compare: string;
}) {
  const [state, setState] = useState<ShellState>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const hashToken = new URLSearchParams(window.location.hash.slice(1)).get("share") || "";
      const shareToken = share || hashToken;
      if (shareToken) {
        try {
          const result = await decodeSharePayload(shareToken);
          if (!cancelled) setState({ kind: "report", result, shared: true });
        } catch (error) {
          if (!cancelled) {
            setState({
              kind: "error",
              message: error instanceof Error ? error.message : "This shared report is invalid.",
            });
          }
        }
        return;
      }
      if (compare) {
        const ids = compare.split(",").filter(Boolean);
        if (ids.length !== 2 || ids[0] === ids[1]) {
          setState({ kind: "error", message: "Choose two different reports from this device to compare." });
          return;
        }
        const first = getStoredAudit(ids[0]);
        const second = getStoredAudit(ids[1]);
        if (first && second) setState({ kind: "compare", reports: [first, second] });
        else setState({ kind: "error", message: "One or both reports are no longer stored on this device." });
        return;
      }
      const stored = getStoredAudit(localId);
      if (stored) setState({ kind: "report", result: stored.result, shared: false });
      else setState({ kind: "error", message: "This report is not stored on this device." });
    }
    void load();
    return () => { cancelled = true; };
  }, [compare, localId, share]);

  if (state.kind === "loading") {
    return (
      <div className="report-state" aria-live="polite">
        <span className="pulse-dot" />
        <h1>Opening report…</h1>
        <p>Validating the local or self-contained report payload.</p>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="report-state report-state--error" role="alert">
        <p className="eyebrow"><span>Blocked</span> Report unavailable</p>
        <h1>{state.message}</h1>
        <p>Shared data is never used to launch a scan automatically. Return home to open a report from this device or start a new diagnostic yourself.</p>
        <Link className="button button--primary" href="/">Return to AgentLens</Link>
      </div>
    );
  }

  if (state.kind === "compare") return <ReportCompare reports={state.reports} />;
  return <AuditReport result={state.result} shared={state.shared} />;
}
