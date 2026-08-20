import type { AuditResult } from "@/types/audit";

export const MAX_SHARE_PAYLOAD_CHARS = 6 * 1024;
const MAX_DECOMPRESSED_BYTES = 160 * 1024;

interface ShareEnvelope {
  v: 1;
  result: AuditResult;
}

export interface ShareEncodeResult {
  value: string | null;
  error: string | null;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 8192;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Invalid share encoding.");
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    Math.ceil(value.length / 4) * 4,
    "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function streamToBytes(
  stream: ReadableStream<Uint8Array>,
  limit: number,
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new Error("Shared report expands beyond the safety limit.");
    }
    chunks.push(value);
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return joined;
}

function isSafeUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isAuditResult(value: unknown): value is AuditResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<AuditResult>;
  return (
    result.schemaVersion === "1.0.0" &&
    typeof result.id === "string" &&
    typeof result.createdAt === "string" &&
    ["complete", "partial", "blocked", "failed"].includes(result.status || "") &&
    typeof result.verdict === "string" &&
    result.verdict.length <= 4000 &&
    !!result.execution &&
    ["inferred", "owned-fixture"].includes(result.execution.kind || "") &&
    ["inferred", "executed"].includes(result.execution.qualifier || "") &&
    !!result.target &&
    isSafeUrl(result.target.submittedUrl) &&
    isSafeUrl(result.target.finalUrl) &&
    typeof result.target.hostname === "string" &&
    result.target.hostname.length <= 255 &&
    Array.isArray(result.scores) &&
    result.scores.length <= 4 &&
    Array.isArray(result.fields) &&
    result.fields.length <= 100 &&
    Array.isArray(result.journeys) &&
    result.journeys.length <= 6 &&
    Array.isArray(result.findings) &&
    result.findings.length <= 100 &&
    Array.isArray(result.evidence) &&
    result.evidence.length <= 200 &&
    Array.isArray(result.trace) &&
    result.trace.length <= 300 &&
    !!result.limitations &&
    Array.isArray(result.limitations.statements)
  );
}

export async function encodeSharePayload(
  result: AuditResult,
): Promise<ShareEncodeResult> {
  if (
    typeof CompressionStream === "undefined" ||
    typeof TextEncoder === "undefined"
  ) {
    return {
      value: null,
      error: "Secure compact sharing is not supported in this browser.",
    };
  }
  try {
    const envelope: ShareEnvelope = { v: 1, result };
    const input = new TextEncoder().encode(JSON.stringify(envelope));
    if (input.byteLength > MAX_DECOMPRESSED_BYTES) {
      return {
        value: null,
        error: "This evidence-rich report is too large for a safe self-contained link.",
      };
    }
    const compressed = await streamToBytes(
      new Blob([input]).stream().pipeThrough(new CompressionStream("gzip")),
      MAX_SHARE_PAYLOAD_CHARS,
    );
    const value = bytesToBase64Url(compressed);
    if (value.length > MAX_SHARE_PAYLOAD_CHARS) {
      return {
        value: null,
        error: "This evidence-rich report exceeds the strict 6 KB sharing limit.",
      };
    }
    return { value, error: null };
  } catch {
    return {
      value: null,
      error: "A safe self-contained share link could not be created.",
    };
  }
}

export async function decodeSharePayload(value: string): Promise<AuditResult> {
  if (
    !value ||
    value.length > MAX_SHARE_PAYLOAD_CHARS ||
    typeof DecompressionStream === "undefined"
  ) {
    throw new Error("The shared report is unsupported or exceeds the 6 KB limit.");
  }
  const compressed = base64UrlToBytes(value);
  const output = await streamToBytes(
    new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip")),
    MAX_DECOMPRESSED_BYTES,
  );
  const parsed: unknown = JSON.parse(new TextDecoder().decode(output));
  if (!parsed || typeof parsed !== "object") throw new Error("Invalid shared report.");
  const envelope = parsed as Partial<ShareEnvelope>;
  if (envelope.v !== 1 || !isAuditResult(envelope.result)) {
    throw new Error("The shared report failed schema validation.");
  }
  return envelope.result;
}
