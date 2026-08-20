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

const MAX_STREAM_BYTES = 1024 * 1024;
const MAX_NDJSON_LINE_CHARS = 512 * 1024;
const MAX_TRACE_EVENTS = 300;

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

class StreamLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StreamLimitError";
  }
}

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
    trace.id.length <= 300 &&
    typeof trace.label === "string" &&
    trace.label.length <= 1000 &&
    typeof trace.detail === "string" &&
    trace.detail.length <= 6000 &&
    typeof trace.observedAt === "string" &&
    trace.observedAt.length <= 100 &&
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
      error.message.length <= 4000 &&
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

function statusError(response: Response): AuditError {
  if (response.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    return {
      code: "RATE_LIMITED",
      message: retryAfter
        ? `The audit service is rate limited. Retry after ${retryAfter}.`
        : "The audit service is rate limited. Please wait before retrying.",
      recoverable: true,
    };
  }
  if (response.status === 413) {
    return {
      code: "TOO_LARGE",
      message: "The audit service rejected a response that was too large to process safely.",
      recoverable: false,
    };
  }
  const status = response.statusText
    ? `HTTP ${response.status} ${response.statusText}`
    : `HTTP ${response.status}`;
  return {
    code: response.status >= 500 ? "INTERNAL" : "FETCH_BLOCKED",
    message: `The audit service returned ${status} without a valid audit error.`,
    recoverable: response.status >= 500 || response.status === 408,
  };
}

async function readBoundedText(body: ReadableStream<Uint8Array>): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let output = "";
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      output += decoder.decode();
      return output;
    }
    totalBytes += value.byteLength;
    if (totalBytes > MAX_STREAM_BYTES) {
      await reader.cancel();
      throw new StreamLimitError(
        `The audit response exceeded the ${MAX_STREAM_BYTES.toLocaleString()} byte browser safety limit.`,
      );
    }
    output += decoder.decode(value, { stream: true });
  }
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
    const traceIds = new Set<string>();
    const consume = (raw: unknown): boolean => {
      if (controllerRef.current !== controller) return true;
      if (terminalSeen || terminalRef.current) return true;
      const event = readStreamEvent(raw);
      if (!event) throw new Error("The audit service returned an invalid event.");
      if (event.type === "trace") {
        if (!traceIds.has(event.trace.id)) {
          if (traceIds.size >= MAX_TRACE_EVENTS) {
            throw new StreamLimitError(
              `The audit emitted more than ${MAX_TRACE_EVENTS} unique trace events. The stream was stopped to protect this browser.`,
            );
          }
          traceIds.add(event.trace.id);
        }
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
      let stored: ReturnType<typeof saveAudit> | null = null;
      try {
        stored = saveAudit(event.result);
      } catch {
        stored = null;
      }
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

      const declaredLength = Number(response.headers.get("content-length"));
      if (Number.isFinite(declaredLength) && declaredLength > MAX_STREAM_BYTES) {
        await response.body?.cancel();
        throw new StreamLimitError(
          `The audit response declared more than ${MAX_STREAM_BYTES.toLocaleString()} bytes and was stopped.`,
        );
      }

      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("application/json") || !response.body) {
        let payload: unknown = null;
        if (response.body) {
          const bodyText = await readBoundedText(response.body);
          try {
            payload = JSON.parse(bodyText) as unknown;
          } catch {
            payload = null;
          }
        }
        if (payload && readStreamEvent(payload)) {
          consume(payload);
        } else {
          consume(
            response.ok
              ? {
                  type: "error",
                  error: {
                    code: "INTERNAL",
                    message: "The audit service returned JSON that did not match the audit protocol.",
                    recoverable: true,
                  },
                }
              : { type: "error", error: statusError(response) },
          );
        }
        return;
      }

      if (!response.ok) {
        await response.body.cancel();
        consume({ type: "error", error: statusError(response) });
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
        } else {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_STREAM_BYTES) {
            await reader.cancel();
            throw new StreamLimitError(
              `The audit stream exceeded the ${MAX_STREAM_BYTES.toLocaleString()} byte browser safety limit.`,
            );
          }
          buffer += decoder.decode(value, { stream: true });
        }

        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        if (buffer.length > MAX_NDJSON_LINE_CHARS) {
          await reader.cancel();
          throw new StreamLimitError(
            `An audit event exceeded the ${MAX_NDJSON_LINE_CHARS.toLocaleString()} character safety limit.`,
          );
        }
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          if (trimmed.length > MAX_NDJSON_LINE_CHARS) {
            await reader.cancel();
            throw new StreamLimitError(
              `An audit event exceeded the ${MAX_NDJSON_LINE_CHARS.toLocaleString()} character safety limit.`,
            );
          }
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
      const cancelledByCaller = controller.signal.aborted;
      if (!cancelledByCaller) controller.abort();
      if (cancelledByCaller) {
        setState("cancelled");
        return;
      }
      if (!terminalRef.current) {
        terminalRef.current = true;
        setError({
          code: caught instanceof StreamLimitError ? "TOO_LARGE" : "INTERNAL",
          message: caught instanceof Error ? caught.message : "The audit could not be completed.",
          recoverable: true,
        });
        setState("error");
      }
    }
  }, [demo, initialUrl, router]);

  useEffect(() => {
    const autoStart = window.setTimeout(() => {
      void run();
    }, 0);
    return () => {
      window.clearTimeout(autoStart);
      controllerRef.current?.abort();
    };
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
