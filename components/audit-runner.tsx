"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AuditError,
  AuditRequest,
  AuditStreamEvent,
  TraceEvent,
} from "@/types/audit";
import {
  isAuditResult,
  saveAudit,
} from "@/lib/storage/audit-history";

type RunnerState = "preparing" | "running" | "complete" | "cancelled" | "error";

const ERROR_CODES: AuditError["code"][] = [
  "INVALID_URL",
  "PRIVATE_NETWORK",
  "FETCH_BLOCKED",
  "TIMEOUT",
  "TOO_LARGE",
  "RATE_LIMITED",
  "UNSUPPORTED_CONTENT",
  "INTERNAL",
  "NOT_IMPLEMENTED",
];

function safeExternalUrl(value: string): string | null {
  if (!value || value.length > 2048) return null;
  try {
    const parsed = new URL(value);
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      !parsed.hostname
    ) return null;
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return null;
  }
}

function isTrace(value: unknown): value is TraceEvent {
  if (!value || typeof value !== "object") return false;
  const trace = value as Partial<TraceEvent>;
  return (
    typeof trace.id === "string" &&
    typeof trace.label === "string" &&
    typeof trace.detail === "string" &&
    typeof trace.observedAt === "string" &&
    ["safety", "retrieval", "extraction", "traversal", "scoring"].includes(trace.phase || "") &&
    ["pass", "warn", "fail", "skipped", "not-tested", "running"].includes(trace.status || "")
  );
}

function readStreamEvent(value: unknown): AuditStreamEvent | null {
  if (!value || typeof value !== "object") return null;
  const event = value as { type?: unknown; trace?: unknown; result?: unknown; error?: unknown };
  if (event.type === "trace" && isTrace(event.trace)) {
    return { type: "trace", trace: event.trace };
  }
  if (event.type === "result" && isAuditResult(event.result)) {
    return { type: "result", result: event.result };
  }
  if (event.type === "error" && event.error && typeof event.error === "object") {
    const error = event.error as Partial<AuditError>;
    if (
      typeof error.message === "string" &&
      typeof error.code === "string" &&
      ERROR_CODES.includes(error.code as AuditError["code"])
    ) {
      return {
        type: "error",
        error: {
          code: error.code as AuditError["code"],
          message: error.message,
          recoverable: Boolean(error.recoverable),
        },
      };
    }
  }
  return null;
}

function phaseLabel(phase: TraceEvent["phase"]): string {
  return {
    safety: "Safety",
    retrieval: "Retrieval",
    extraction: "Extraction",
    traversal: "Journey",
    scoring: "Scoring",
  }[phase];
}

export function AuditRunner({
  initialUrl,
  demo,
}: {
  initialUrl: string;
  demo?: "good" | "broken";
}) {
  const router = useRouter();
  const [state, setState] = useState<RunnerState>("preparing");
  const [traces, setTraces] = useState<TraceEvent[]>([]);
  const [error, setError] = useState<AuditError | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const terminalRef = useRef(false);

  const displayTarget = demo
    ? demo === "good" ? "Northstar Goods controlled fixture" : "Fogline Supply controlled fixture"
    : initialUrl;

  const run = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    terminalRef.current = false;
    setTraces([]);
    setError(null);
    setState("running");

    let terminalSeen = false;
    const consume = (raw: unknown): boolean => {
      if (controllerRef.current !== controller) return true;
      if (terminalSeen || terminalRef.current) return true;
      const event = readStreamEvent(raw);
      if (!event) throw new Error("The audit service returned an invalid event.");
      if (event.type === "trace") {
        setTraces((current) => {
          const existing = current.findIndex((trace) => trace.id === event.trace.id);
          if (existing === -1) return [...current, event.trace];
          const next = [...current];
          next[existing] = event.trace;
          return next;
        });
        return false;
      }

      terminalSeen = true;
      terminalRef.current = true;
      if (event.type === "error") {
        setError(event.error);
        setState("error");
        return true;
      }

      setState("complete");
      const stored = saveAudit(event.result);
      if (!stored) {
        setError({
          code: "INTERNAL",
          message: "The validated report completed, but this browser blocked device storage.",
          recoverable: true,
        });
        setState("error");
        return true;
      }
      router.replace(`/report?id=${encodeURIComponent(stored.localId)}`);
      return true;
    };

    try {
      let target = safeExternalUrl(initialUrl);
      if (demo) target = `${window.location.origin}/fixtures/${demo}`;
      if (!target) {
        consume({
          type: "error",
          error: {
            code: "INVALID_URL",
            message: "Enter a public http or https storefront URL.",
            recoverable: true,
          },
        });
        return;
      }

      const request: AuditRequest = { url: target, ...(demo ? { demo } : {}) };
      const response = await fetch("/api/audit", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/x-ndjson, application/json",
        },
        body: JSON.stringify(request),
        signal: controller.signal,
      });

      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("application/json") || !response.body) {
        const payload: unknown = await response.json().catch(() => null);
        if (payload) consume(payload);
        else {
          consume({
            type: "error",
            error: {
              code: "INTERNAL",
              message: `Audit service returned HTTP ${response.status} without a readable error.`,
              recoverable: response.status >= 500,
            },
          });
        }
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          if (consume(JSON.parse(trimmed) as unknown)) {
            await reader.cancel();
            return;
          }
        }
        if (done) break;
      }
      if (buffer.trim() && consume(JSON.parse(buffer.trim()) as unknown)) return;
      if (!terminalSeen) {
        throw new Error("The audit stream ended before a result was returned.");
      }
    } catch (caught) {
      if (controllerRef.current !== controller) return;
      if (controller.signal.aborted) {
        setState("cancelled");
        return;
      }
      if (!terminalRef.current) {
        terminalRef.current = true;
        setError({
          code: "INTERNAL",
          message: caught instanceof Error ? caught.message : "The audit could not be completed.",
          recoverable: true,
        });
        setState("error");
      }
    }
  }, [demo, initialUrl, router]);

  useEffect(() => {
    void run();
    return () => controllerRef.current?.abort();
  }, [run]);

  const completed = traces.filter((trace) => trace.status !== "running").length;

  return (
    <section className="scan-shell" aria-labelledby="scan-title">
      <div className="scan-shell__meta">
        <Link className="back-link" href="/">← Back</Link>
        <span className="execution-chip">
          {demo ? "Controlled fixture · execution eligible" : "External storefront · read-only"}
        </span>
      </div>
      <div className="scan-header">
        <p className="eyebrow"><span>Live</span> Observation trace</p>
        <h1 id="scan-title">
          {state === "error" ? "The diagnostic stopped." :
            state === "cancelled" ? "Diagnostic cancelled." :
            state === "complete" ? "Report assembled." :
            "Observing the evidence surface."}
        </h1>
        <p className="scan-target">{displayTarget || "No target provided"}</p>
      </div>

      <div className="scan-console" aria-live="polite" aria-busy={state === "running"}>
        <div className="scan-console__top">
          <span>Trace events received</span>
          <span>{completed}/{traces.length || "—"} settled</span>
        </div>
        {traces.length === 0 && state === "running" && (
          <div className="trace-empty">
            <span className="pulse-dot" aria-hidden="true" />
            <div>
              <strong>Waiting for the first observation…</strong>
              <p>Progress appears only when the audit service returns real evidence.</p>
            </div>
          </div>
        )}
        <ol className="trace-list">
          {traces.map((trace) => (
            <li key={trace.id} className={`trace-item trace-item--${trace.status}`}>
              <span className="trace-item__glyph" aria-hidden="true">
                {trace.status === "pass" ? "✓" : trace.status === "fail" ? "×" : trace.status === "running" ? "·" : "!"}
              </span>
              <div>
                <div className="trace-item__title">
                  <strong>{trace.label}</strong>
                  <span>{phaseLabel(trace.phase)}</span>
                </div>
                <p>{trace.detail}</p>
                <time dateTime={trace.observedAt}>{new Date(trace.observedAt).toLocaleTimeString()}</time>
              </div>
            </li>
          ))}
        </ol>

        {state === "error" && error && (
          <div className="scan-message scan-message--error" role="alert">
            <span>{error.code.replaceAll("_", " ")}</span>
            <h2>{error.message}</h2>
            <p>{error.recoverable ? "You can retry this diagnostic." : "Review the URL or choose a controlled demo."}</p>
          </div>
        )}
        {state === "cancelled" && (
          <div className="scan-message">
            <span>Cancelled safely</span>
            <h2>No further requests are running.</h2>
            <p>The observations above are the only events received before cancellation.</p>
          </div>
        )}
      </div>

      <div className="scan-actions">
        {state === "running" && (
          <button className="button button--outline" type="button" onClick={() => controllerRef.current?.abort()}>
            Cancel diagnostic
          </button>
        )}
        {(state === "error" || state === "cancelled") && (
          <>
            <button className="button button--primary" type="button" onClick={() => void run()}>
              Retry
            </button>
            <Link className="button button--outline" href="/">Choose another store</Link>
          </>
        )}
      </div>
      <p className="scan-footnote">
        External sites are observed with read-only requests. A visible executed badge is reserved for allowlisted owned fixtures and comes only from the server result.
      </p>
    </section>
  );
}
