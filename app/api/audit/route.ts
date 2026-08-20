import type { AuditError, AuditRequest, AuditStreamEvent } from "@/types/audit";
import { deriveAuditPlan } from "@/lib/audit/execution";
import { runAudit } from "@/lib/audit/engine";
import { NdjsonTerminalWriter } from "@/lib/audit/ndjson";
import { hasValidBrowserOrigin, rateLimit, type InstanceRateLimiter } from "@/lib/audit/rate-limit";
import { trustedOriginFromEnv, type ServerEnvironment } from "@/lib/audit/trusted-origin";
import { SafeFetchError } from "@/lib/fetch/errors";

export const runtime = "nodejs";
export const maxDuration = 30;

const NDJSON = "application/x-ndjson; charset=utf-8";
const MAX_REQUEST_BODY_BYTES = 8_192;

export interface AuditRouteDependencies {
  environment?: ServerEnvironment;
  limiter?: InstanceRateLimiter;
  executeAudit?: typeof runAudit;
}

function streamResponse(
  task: (writer: NdjsonTerminalWriter, signal: AbortSignal) => Promise<void>,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  const encoder = new TextEncoder();
  const workController = new AbortController();
  let activeWriter: NdjsonTerminalWriter | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const writer = new NdjsonTerminalWriter(
        (line) => controller.enqueue(encoder.encode(line)),
        () => controller.close(),
      );
      activeWriter = writer;
      void task(writer, workController.signal)
        .catch((error: unknown) => {
          if (!writer.hasTerminal && writer.isWritable) writer.write({ type: "error", error: toAuditError(error) });
        })
        .finally(() => writer.finish());
    },
    cancel() {
      workController.abort(new SafeFetchError("FETCH_BLOCKED", "The response stream was canceled by its client."));
      activeWriter?.disconnect();
    },
  });
  return new Response(stream, {
    status,
    headers: {
      "content-type": NDJSON,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
  });
}

function errorResponse(error: AuditError, status: number, headers: Record<string, string> = {}): Response {
  return streamResponse(async (writer) => { writer.write({ type: "error", error }); }, status, headers);
}

function toAuditError(error: unknown): AuditError {
  if (error instanceof SafeFetchError) {
    return { code: error.code, message: error.message, recoverable: error.recoverable };
  }
  return {
    code: "INTERNAL",
    message: "The audit stopped unexpectedly without producing unsupported claims.",
    recoverable: true,
  };
}

export async function readBoundedRequestBody(request: Request, maximumBytes = MAX_REQUEST_BODY_BYTES): Promise<string> {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    throw new SafeFetchError("TOO_LARGE", "The audit request body is too large.", false);
  }
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
        await reader.cancel("request body limit exceeded").catch(() => undefined);
        throw new SafeFetchError("TOO_LARGE", "The audit request body is too large.", false);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

function parseAuditRequest(text: string): AuditRequest {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new SafeFetchError("INVALID_URL", "The request body must be valid JSON.", false);
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new SafeFetchError("INVALID_URL", "The request body must be an object.", false);
  }
  const object = value as Record<string, unknown>;
  if (typeof object.url !== "string") throw new SafeFetchError("INVALID_URL", "The url field must be a string.", false);
  if (object.demo !== undefined && object.demo !== "good" && object.demo !== "broken") {
    throw new SafeFetchError("INVALID_URL", "The demo field must be good or broken.", false);
  }
  return { url: object.url, ...(object.demo ? { demo: object.demo as "good" | "broken" } : {}) };
}

export async function handleAuditPost(request: Request, dependencies: AuditRouteDependencies = {}): Promise<Response> {
  const trustedOrigin = trustedOriginFromEnv(dependencies.environment ?? process.env);
  if (!hasValidBrowserOrigin(request, trustedOrigin)) {
    return errorResponse({ code: "FETCH_BLOCKED", message: "Cross-origin browser audit requests are blocked.", recoverable: false }, 403);
  }
  const limit = dependencies.limiter?.check() ?? rateLimit();
  if (!limit.allowed) {
    return errorResponse(
      { code: "RATE_LIMITED", message: "This instance is receiving too many audits; retry shortly.", recoverable: true },
      429,
      { "retry-after": String(limit.retryAfter) },
    );
  }

  let input: AuditRequest;
  try {
    input = parseAuditRequest(await readBoundedRequestBody(request));
  } catch (error) {
    const auditError = toAuditError(error);
    return errorResponse(auditError, auditError.code === "TOO_LARGE" ? 413 : 400);
  }

  let plan: ReturnType<typeof deriveAuditPlan>;
  try {
    plan = deriveAuditPlan(trustedOrigin, input);
  } catch (error) {
    const auditError = toAuditError(error);
    return errorResponse(auditError, auditError.code === "FETCH_BLOCKED" ? 403 : 400);
  }

  const executeAudit = dependencies.executeAudit ?? runAudit;
  return streamResponse(async (writer, signal) => {
    const result = await executeAudit(plan, (trace) => { writer.write({ type: "trace", trace }); }, { signal });
    const terminal: AuditStreamEvent = { type: "result", result };
    writer.write(terminal);
  });
}

export async function POST(request: Request): Promise<Response> {
  return handleAuditPost(request);
}
