import { randomUUID } from "node:crypto";

import type { AuditResult, AuditStatus, TraceEvent } from "@/types/audit";
import type { AuditPlan } from "@/lib/audit/execution";
import { isOwnedFixturePlan, markFixtureCartExecuted, ownedFixtureCartBody } from "@/lib/audit/execution";
import { FetchBudget, safeFetch, type DnsResolver, type SafeTransport } from "@/lib/fetch/safe-fetch";
import { SafeFetchError } from "@/lib/fetch/errors";
import { mergeShopifyProducts, parseProductHtml } from "@/lib/parsers/product";
import { buildFindings, buildJourneys, scoreAudit } from "@/lib/scoring/score";

export interface AuditDependencies {
  resolver?: DnsResolver;
  transport?: SafeTransport;
  now?: () => Date;
  signal?: AbortSignal;
}

export type TraceEmitter = (trace: TraceEvent) => void | Promise<void>;

function assertAuditActive(signal?: AbortSignal): void {
  if (signal?.aborted) throw new SafeFetchError("FETCH_BLOCKED", "The audit was canceled by its client.");
}

export async function runAudit(plan: AuditPlan, emitTrace: TraceEmitter, dependencies: AuditDependencies = {}): Promise<AuditResult> {
  const now = dependencies.now ?? (() => new Date());
  assertAuditActive(dependencies.signal);
  const trace: TraceEvent[] = [];
  let traceIndex = 0;
  const observe = async (
    phase: TraceEvent["phase"],
    label: string,
    status: TraceEvent["status"],
    detail: string,
    metrics?: TraceEvent["metrics"],
  ): Promise<void> => {
    const event: TraceEvent = { id: `trace-${++traceIndex}`, phase, label, status, detail, observedAt: now().toISOString(), metrics };
    trace.push(event);
    await emitTrace(event);
  };

  await observe("safety", "Trust boundary selected", "pass", plan.fixture
    ? `The server replaced the submitted URL with exact allowlisted path ${plan.targetUrl.pathname}.`
    : "The submitted target is read-only and cannot receive fixture execution status.");

  const budget = new FetchBudget({ globalMs: 20_000, maxRequests: 4 });
  const fetchOptions = {
    resolver: dependencies.resolver,
    transport: dependencies.transport,
    signal: dependencies.signal,
    onHop: async (hop: { url: string; status: number; address: string; redirect: boolean }) => {
      await observe("retrieval", hop.redirect ? "Validated redirect hop" : "Retrieved target hop", hop.status < 500 ? "pass" : "warn", `${hop.url} returned HTTP ${hop.status} through pinned address ${hop.address}.`, { httpStatus: hop.status, redirect: hop.redirect });
    },
  };
  const page = await safeFetch(plan.targetUrl, budget, fetchOptions);
  assertAuditActive(dependencies.signal);
  if (page.status < 200 || page.status >= 400) throw new SafeFetchError("FETCH_BLOCKED", `The product page returned HTTP ${page.status}.`);
  const contentType = String(page.headers["content-type"] ?? "").toLowerCase();
  if (contentType && !contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
    throw new SafeFetchError("UNSUPPORTED_CONTENT", "The target did not return an HTML product page.");
  }
  await observe("safety", "Public address validation", "pass", "Every DNS answer was classified before the socket used one pinned public address.", { requestsUsed: budget.requestsUsed });

  let parsed = parseProductHtml(page.text, page.url, now().toISOString(), page.status);
  assertAuditActive(dependencies.signal);
  parsed.evidence.unshift({
    id: "ev-http",
    source: "http-header",
    url: page.url,
    excerpt: `HTTP ${page.status}; content-type ${contentType || "not supplied"}.`,
    fetchedAt: now().toISOString(),
    httpStatus: page.status,
    note: "Page-level evidence for absence findings; target content is always rendered as text.",
  });
  await observe("extraction", "Bounded product extraction", parsed.parseWarnings.length ? "warn" : "pass", `Recovered ${parsed.fields.filter((field) => field.present).length} of ${parsed.fields.length} bounded product facts.`, { evidenceItems: parsed.evidence.length, jsonLdProduct: parsed.jsonLdProductFound });

  const skippedChecks: Array<{ id: string; reason: string }> = [];
  let optionalCompleted = 0;
  let optionalPlanned = 0;
  let partial = parsed.parseWarnings.length > 0;
  if (parsed.platform === "shopify" && budget.requestsUsed < budget.maxRequests) {
    optionalPlanned += 1;
    const endpoint = new URL("/products.json?limit=5", new URL(page.url).origin);
    try {
      const products = await safeFetch(endpoint, budget, { ...fetchOptions, sameOrigin: endpoint.origin, maxBodyBytes: 500_000 });
      if (products.status >= 200 && products.status < 300) {
        parsed = mergeShopifyProducts(parsed, products.text, products.url, now().toISOString());
        optionalCompleted += 1;
        await observe("extraction", "Shopify documented product feed", "pass", "The same-origin /products.json?limit=5 endpoint was parsed within the shared request budget.");
      } else {
        partial = true;
        skippedChecks.push({ id: "shopify-products", reason: `The optional same-origin endpoint returned HTTP ${products.status}.` });
        await observe("extraction", "Shopify documented product feed", "warn", `The optional endpoint returned HTTP ${products.status}; page evidence remains usable.`);
      }
    } catch (error) {
      partial = true;
      skippedChecks.push({ id: "shopify-products", reason: error instanceof Error ? error.message : "Optional endpoint failed." });
      await observe("extraction", "Shopify documented product feed", "warn", "The optional same-origin endpoint was unavailable; no cross-origin fallback was attempted.");
    }
  } else if (parsed.platform === "shopify") {
    skippedChecks.push({ id: "shopify-products", reason: "The shared four-request budget had no capacity for the optional endpoint." });
    partial = true;
  }

  let execution = plan.execution;
  optionalPlanned += 1;
  if (plan.fixture === "good" && isOwnedFixturePlan(plan) && parsed.cartAction) {
    let cartUrl: URL | null = null;
    try {
      cartUrl = new URL(parsed.cartAction, plan.targetUrl.origin);
      if (cartUrl.pathname !== "/fixtures/cart" || cartUrl.search || cartUrl.hash) cartUrl = null;
    } catch {
      cartUrl = null;
    }
    if (cartUrl && budget.requestsUsed < budget.maxRequests) {
      try {
        const cart = await safeFetch(cartUrl, budget, {
          ...fetchOptions,
          method: "POST",
          sameOrigin: plan.targetUrl.origin,
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: ownedFixtureCartBody(),
          maxRedirects: 0,
          maxBodyBytes: 100_000,
        });
        if (cart.status >= 200 && cart.status < 300) {
          execution = markFixtureCartExecuted(plan, cartUrl);
          optionalCompleted += 1;
          parsed.evidence.push({ id: `ev-${parsed.evidence.length + 1}`, source: "fixture-execution", url: cartUrl.href, excerpt: `Simulated cart returned HTTP ${cart.status}.`, fetchedAt: now().toISOString(), httpStatus: cart.status, note: "Executed only after the server-derived fixture invariant passed." });
          await observe("traversal", "Owned fixture cart simulation", "pass", "The exact allowlisted fixture cart endpoint accepted a simulated quantity of one.");
        } else {
          skippedChecks.push({ id: "fixture-cart", reason: `The fixture cart returned HTTP ${cart.status}.` });
          await observe("traversal", "Owned fixture cart simulation", "warn", "The allowlisted endpoint did not complete; transaction claims remain inferred.");
        }
      } catch (error) {
        skippedChecks.push({ id: "fixture-cart", reason: error instanceof Error ? error.message : "Fixture cart simulation failed." });
        await observe("traversal", "Owned fixture cart simulation", "warn", "The simulation failed safely; transaction claims remain inferred.");
      }
    } else {
      skippedChecks.push({ id: "fixture-cart", reason: "The product form did not resolve to the exact fixture cart path or the request budget was exhausted." });
    }
  } else {
    skippedChecks.push({ id: "fixture-cart", reason: plan.fixture === "good" ? "No explicit allowlisted cart form was recovered." : "External and broken-fixture targets are read-only." });
  }

  assertAuditActive(dependencies.signal);
  const usableFields = parsed.fields.filter((field) => field.present).length;
  const confidence: AuditResult["coverage"]["confidence"] = usableFields < 2 ? "insufficient" : usableFields < 6 || partial ? "medium" : "high";
  const journeys = buildJourneys(parsed.fields, execution);
  for (const journey of journeys) {
    await observe("traversal", `${journey.label} traversal`, journey.status === "complete" ? "pass" : journey.status === "partial" ? "warn" : "fail", journey.verdict);
  }
  const scores = scoreAudit(parsed.fields, parsed.jsonLdProductFound, confidence);
  const findings = buildFindings(parsed.fields, parsed.evidence, parsed.jsonLdProductFound);
  await observe("scoring", "Decomposable scores", confidence === "insufficient" ? "skipped" : "pass", confidence === "insufficient"
    ? "Coverage was insufficient, so headline values are null."
    : `Machine comprehension ${scores[0].value}/100; transaction readiness ${scores[1].value}/100.`, { confidence });

  const status: AuditStatus = confidence === "insufficient" || confidence === "medium" || partial ? "partial" : "complete";
  const completedChecks = 7 + optionalCompleted;
  const pageUrl = new URL(page.url);
  return {
    schemaVersion: "1.0.0",
    id: randomUUID(),
    createdAt: now().toISOString(),
    status,
    execution,
    verdict: confidence === "insufficient"
      ? "The page did not expose enough product evidence for defensible scores."
      : `${execution.qualifier === "executed" ? "Executed fixture evidence" : "Read-only evidence"} produced ${findings.length} prioritized finding${findings.length === 1 ? "" : "s"}.`,
    target: {
      submittedUrl: plan.submittedUrl,
      finalUrl: page.url,
      hostname: pageUrl.hostname,
      pageTitle: parsed.title,
      platform: parsed.platform,
    },
    coverage: {
      plannedChecks: 8 + optionalPlanned,
      completedChecks,
      skippedChecks,
      confidence,
    },
    scores,
    fields: parsed.fields,
    journeys,
    findings,
    evidence: parsed.evidence,
    trace,
    limitations: {
      statements: [
        execution.kind === "inferred" ? "External targets are read-only; transaction readiness is inferred, never executed." : execution.statement,
        "The v1 parser inspects bounded server-returned HTML and documented same-origin data; it does not execute page JavaScript.",
        "Retrieval is capped at four requests, three redirects, bounded decompressed bytes, and a 20-second global deadline.",
        "System DNS work is capped at eight outstanding lookups per instance; timed-out OS lookups may occupy those bounded slots until their callbacks return.",
        ...parsed.parseWarnings,
      ],
    },
  };
}
