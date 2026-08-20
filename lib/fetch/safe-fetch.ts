import { promises as dns } from "node:dns";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { Readable, Transform } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

import { SafeFetchError } from "@/lib/fetch/errors";
import { blockedAddressReason, isForbiddenHostname } from "@/lib/fetch/ip";

const DEFAULT_GLOBAL_MS = 20_000;
const DEFAULT_HOP_MS = 7_000;
const DEFAULT_BODY_BYTES = 1_250_000;
const DEFAULT_WIRE_BYTES = 2_000_000;
const DEFAULT_MAX_REQUESTS = 4;
const DEFAULT_MAX_REDIRECTS = 3;
export const AUDITOR_USER_AGENT = "AgentReadinessAuditor/1.0 (+https://github.com/anchitjaincfa/agent-readiness-auditor)";

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

export type DnsResolver = (hostname: string) => Promise<readonly ResolvedAddress[]>;

export interface ValidatedTarget {
  url: URL;
  addresses: readonly ResolvedAddress[];
  pinned: ResolvedAddress;
}

export interface TransportResponse {
  status: number;
  headers: IncomingHttpHeaders;
  body: Uint8Array;
}

export type SafeTransport = (
  target: ValidatedTarget,
  init: { method: "GET" | "HEAD" | "POST"; headers: Record<string, string>; body?: string; timeoutMs: number; maxBodyBytes: number },
) => Promise<TransportResponse>;

export interface SafeFetchOptions {
  method?: "GET" | "HEAD" | "POST";
  headers?: Record<string, string>;
  body?: string;
  sameOrigin?: string;
  maxRedirects?: number;
  maxBodyBytes?: number;
  hopTimeoutMs?: number;
  resolver?: DnsResolver;
  transport?: SafeTransport;
  onHop?: (observation: { url: string; status: number; address: string; redirect: boolean }) => void | Promise<void>;
}

export interface SafeFetchResponse {
  url: string;
  status: number;
  headers: IncomingHttpHeaders;
  body: Uint8Array;
  text: string;
  redirects: string[];
}

export class FetchBudget {
  readonly startedAt: number;
  readonly deadlineAt: number;
  readonly maxRequests: number;
  private usedRequests = 0;

  constructor(options: { globalMs?: number; maxRequests?: number; now?: number } = {}) {
    this.startedAt = options.now ?? Date.now();
    this.deadlineAt = this.startedAt + (options.globalMs ?? DEFAULT_GLOBAL_MS);
    this.maxRequests = options.maxRequests ?? DEFAULT_MAX_REQUESTS;
  }

  consume(now = Date.now()): void {
    if (now >= this.deadlineAt) throw new SafeFetchError("TIMEOUT", "The audit deadline expired before the next request.");
    if (this.usedRequests >= this.maxRequests) throw new SafeFetchError("FETCH_BLOCKED", `The ${this.maxRequests}-request audit budget was exhausted.`);
    this.usedRequests += 1;
  }

  remainingMs(now = Date.now()): number {
    return Math.max(0, this.deadlineAt - now);
  }

  get requestsUsed(): number {
    return this.usedRequests;
  }
}

export function createBoundedResolver(resolver: DnsResolver, maximumOutstanding = 8): DnsResolver {
  let outstanding = 0;
  return async (hostname) => {
    if (outstanding >= maximumOutstanding) {
      throw new SafeFetchError("FETCH_BLOCKED", "The per-instance DNS lookup ceiling is busy; retry shortly.");
    }
    outstanding += 1;
    try {
      return await resolver(hostname);
    } finally {
      outstanding -= 1;
    }
  };
}

const systemResolver: DnsResolver = async (hostname) => {
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => ({ address: record.address, family: record.family as 4 | 6 }));
};

export const defaultResolver: DnsResolver = createBoundedResolver(systemResolver);

function normalizeOrigin(origin: string): string {
  try {
    return new URL(origin).origin;
  } catch {
    throw new SafeFetchError("INVALID_URL", "The same-origin boundary is not a valid URL.", false);
  }
}

export async function validatePublicUrl(rawUrl: string | URL, resolver: DnsResolver = defaultResolver): Promise<ValidatedTarget> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SafeFetchError("INVALID_URL", "Enter an absolute HTTP or HTTPS URL.", false);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new SafeFetchError("INVALID_URL", "Only HTTP and HTTPS URLs are supported.", false);
  }
  if (url.username || url.password) throw new SafeFetchError("INVALID_URL", "URLs containing credentials are rejected.", false);
  if (url.port) throw new SafeFetchError("FETCH_BLOCKED", "Non-default network ports are not permitted.", false);
  const hostname = url.hostname.replace(/^\[/, "").replace(/\]$/, "");
  if (isForbiddenHostname(hostname)) throw new SafeFetchError("PRIVATE_NETWORK", "Local and internal hostnames are blocked.", false);

  let addresses: readonly ResolvedAddress[];
  const literalFamily = isIP(hostname);
  if (literalFamily) {
    addresses = [{ address: hostname, family: literalFamily as 4 | 6 }];
  } else {
    try {
      addresses = await resolver(hostname);
    } catch {
      throw new SafeFetchError("FETCH_BLOCKED", "DNS resolution failed for the target host.");
    }
  }
  if (addresses.length === 0) throw new SafeFetchError("FETCH_BLOCKED", "The target host did not resolve to an address.");
  for (const record of addresses) {
    const reason = blockedAddressReason(record.address);
    if (reason) throw new SafeFetchError("PRIVATE_NETWORK", `The target resolves to a blocked ${reason} address.`, false);
    if (record.family !== isIP(record.address)) throw new SafeFetchError("FETCH_BLOCKED", "DNS returned an inconsistent address family.", false);
  }
  const pinned = [...addresses].sort((left, right) => left.family - right.family || left.address.localeCompare(right.address))[0];
  return { url, addresses, pinned };
}

export function resolveRedirect(current: URL, location: string, sameOrigin?: string): URL {
  let next: URL;
  try {
    next = new URL(location, current);
  } catch {
    throw new SafeFetchError("FETCH_BLOCKED", "The target returned an invalid redirect location.");
  }
  if (next.protocol !== "http:" && next.protocol !== "https:") {
    throw new SafeFetchError("FETCH_BLOCKED", "Redirects to non-HTTP schemes are blocked.", false);
  }
  if (next.username || next.password) throw new SafeFetchError("FETCH_BLOCKED", "Redirects containing credentials are blocked.", false);
  if (sameOrigin && next.origin !== normalizeOrigin(sameOrigin)) {
    throw new SafeFetchError("FETCH_BLOCKED", "A constructed traversal attempted to leave its target origin.", false);
  }
  return next;
}

function decoderFor(headers: IncomingHttpHeaders): Transform | null {
  const encoding = String(headers["content-encoding"] ?? "").trim().toLowerCase();
  if (!encoding || encoding === "identity") return null;
  if (encoding === "gzip" || encoding === "x-gzip") return createGunzip();
  if (encoding === "deflate") return createInflate();
  if (encoding === "br") return createBrotliDecompress();
  throw new SafeFetchError("UNSUPPORTED_CONTENT", `Unsupported content encoding: ${encoding}`);
}

export const nodeTransport: SafeTransport = (target, init) =>
  new Promise((resolve, reject) => {
    const request = target.url.protocol === "https:" ? httpsRequest : httpRequest;
    const connectionHostname = target.url.hostname.replace(/^\[/, "").replace(/\]$/, "");
    const pinnedLookup: LookupFunction = (_hostname, options, callback) => {
      if ("all" in options && options.all === true) {
        callback(null, [{ address: target.pinned.address, family: target.pinned.family }]);
        return;
      }
      callback(null, target.pinned.address, target.pinned.family);
    };
    const options: RequestOptions = {
      protocol: target.url.protocol,
      hostname: connectionHostname,
      path: `${target.url.pathname}${target.url.search}`,
      port: target.url.port || undefined,
      method: init.method,
      headers: {
        ...init.headers,
        host: target.url.host,
        "user-agent": AUDITOR_USER_AGENT,
        "accept-encoding": "gzip, deflate, br",
      },
      servername: isIP(connectionHostname) ? undefined : connectionHostname,
      lookup: pinnedLookup,
      agent: false,
    };
    let firstSemanticError: SafeFetchError | undefined;
    const rememberSemanticError = (error: SafeFetchError): SafeFetchError => {
      firstSemanticError ??= error;
      return firstSemanticError;
    };
    const req = request(options, (response) => {
      const status = response.statusCode ?? 0;
      if (init.method === "HEAD" || status === 204 || status === 304) {
        response.resume();
        resolve({ status, headers: response.headers, body: new Uint8Array() });
        return;
      }
      let wireBytes = 0;
      const wireCap = Math.max(init.maxBodyBytes, DEFAULT_WIRE_BYTES);
      const wireCounter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          wireBytes += chunk.byteLength;
          if (wireBytes > wireCap) callback(rememberSemanticError(new SafeFetchError("TOO_LARGE", "The compressed response exceeded the byte limit.")));
          else callback(null, chunk);
        },
      });
      let stream: Readable = response.pipe(wireCounter);
      try {
        const decoder = decoderFor(response.headers);
        if (decoder) stream = stream.pipe(decoder);
      } catch (error) {
        const failure = rememberSemanticError(
          error instanceof SafeFetchError
            ? error
            : new SafeFetchError("UNSUPPORTED_CONTENT", "The response decompressor could not be initialized."),
        );
        response.destroy(failure);
        reject(failure);
        return;
      }
      void (async () => {
        const chunks: Buffer[] = [];
        let bytes = 0;
        try {
          for await (const rawChunk of stream) {
            const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk as Uint8Array);
            bytes += chunk.byteLength;
            if (bytes > init.maxBodyBytes) {
              const failure = rememberSemanticError(new SafeFetchError("TOO_LARGE", "The decompressed response exceeded the byte limit."));
              response.destroy(failure);
              throw failure;
            }
            chunks.push(chunk);
          }
          resolve({ status, headers: response.headers, body: Buffer.concat(chunks) });
        } catch (error) {
          const failure = error instanceof SafeFetchError
            ? rememberSemanticError(error)
            : rememberSemanticError(new SafeFetchError("UNSUPPORTED_CONTENT", "The response body could not be decompressed."));
          reject(failure);
        }
      })();
    });
    const timer = setTimeout(() => req.destroy(new SafeFetchError("TIMEOUT", "A network hop exceeded its deadline.")), init.timeoutMs);
    req.once("close", () => clearTimeout(timer));
    req.once("error", (error) => reject(
      firstSemanticError ?? (error instanceof SafeFetchError ? error : new SafeFetchError("FETCH_BLOCKED", "The target could not be retrieved.")),
    ));
    if (init.body) req.write(init.body);
    req.end();
  });

async function withinDeadline<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new SafeFetchError("TIMEOUT", message)), Math.max(1, timeoutMs));
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function safeFetch(rawUrl: string | URL, budget: FetchBudget, options: SafeFetchOptions = {}): Promise<SafeFetchResponse> {
  const resolver = options.resolver ?? defaultResolver;
  const transport = options.transport ?? nodeTransport;
  const maxRedirects = Math.min(DEFAULT_MAX_REDIRECTS, Math.max(0, options.maxRedirects ?? DEFAULT_MAX_REDIRECTS));
  const sameOrigin = options.sameOrigin ? normalizeOrigin(options.sameOrigin) : undefined;
  let current = new URL(rawUrl);
  if (sameOrigin && current.origin !== sameOrigin) throw new SafeFetchError("FETCH_BLOCKED", "Constructed traversal URL crossed its origin boundary.", false);
  const redirects: string[] = [];
  const method = options.method ?? "GET";

  for (let hop = 0; ; hop += 1) {
    budget.consume();
    const hopStartedAt = Date.now();
    const hopLimitMs = Math.max(1, Math.min(options.hopTimeoutMs ?? DEFAULT_HOP_MS, budget.remainingMs()));
    if (hopLimitMs <= 1) throw new SafeFetchError("TIMEOUT", "The global audit deadline expired.");
    const validated = await withinDeadline(
      validatePublicUrl(current, resolver),
      hopLimitMs,
      "DNS resolution exceeded the network-hop deadline.",
    );
    const elapsedMs = Date.now() - hopStartedAt;
    const timeoutMs = Math.max(1, Math.min(hopLimitMs - elapsedMs, budget.remainingMs()));
    if (timeoutMs <= 1) throw new SafeFetchError("TIMEOUT", "DNS resolution consumed the network-hop deadline.");
    const response = await transport(validated, {
      method,
      headers: { accept: "text/html,application/xhtml+xml,application/json;q=0.8,*/*;q=0.2", ...(options.headers ?? {}) },
      body: options.body,
      timeoutMs,
      maxBodyBytes: options.maxBodyBytes ?? DEFAULT_BODY_BYTES,
    });
    const location = response.headers.location;
    const redirect = response.status >= 300 && response.status < 400 && typeof location === "string";
    await options.onHop?.({ url: current.href, status: response.status, address: validated.pinned.address, redirect });
    if (!redirect) {
      const body = response.body;
      return { url: current.href, status: response.status, headers: response.headers, body, text: Buffer.from(body).toString("utf8"), redirects };
    }
    if (method !== "GET" && method !== "HEAD") throw new SafeFetchError("FETCH_BLOCKED", "Mutation requests may not follow redirects.", false);
    if (hop >= maxRedirects) throw new SafeFetchError("FETCH_BLOCKED", "The target exceeded the redirect limit.");
    current = resolveRedirect(current, location, sameOrigin);
    redirects.push(current.href);
  }
}
