import type { AuditExecution, AuditRequest } from "@/types/audit";
import { SafeFetchError } from "@/lib/fetch/errors";
import type { TrustedOrigin } from "@/lib/audit/trusted-origin";

const FIXTURE_PATHS = {
  good: "/fixtures/good",
  broken: "/fixtures/broken",
} as const;

export const OWNED_FIXTURE_CART_LINE = Object.freeze({
  sku: "NS-MFP-24-SAGE",
  variant: "alpine-sage",
  quantity: "1",
});

export function ownedFixtureCartBody(): string {
  return new URLSearchParams(OWNED_FIXTURE_CART_LINE).toString();
}

export interface AuditPlan {
  submittedUrl: string;
  targetUrl: URL;
  fixture: "good" | "broken" | null;
  execution: AuditExecution;
}

function executionFor(fixture: AuditPlan["fixture"], executed: boolean): AuditExecution {
  if (!fixture) {
    return {
      kind: "inferred",
      qualifier: "inferred",
      mutationPolicy: "read-only",
      verifiedBy: "none",
      statement: "Transaction readiness was inferred from read-only evidence; no cart action was executed.",
    };
  }
  return {
    kind: "owned-fixture",
    qualifier: executed ? "executed" : "inferred",
    mutationPolicy: "fixture-only",
    verifiedBy: "server-route-allowlist",
    statement: executed
      ? "A simulated cart action was executed only against this deployment's allowlisted fixture endpoint."
      : "This server-derived fixture was eligible for simulation, but no cart action completed; readiness remains inferred.",
  };
}

export function deriveAuditPlan(trustedOrigin: TrustedOrigin | null, input: AuditRequest): AuditPlan {
  const submittedUrl = typeof input.url === "string" ? input.url : "";
  if (input.demo === "good" || input.demo === "broken") {
    if (!trustedOrigin) throw new SafeFetchError("FETCH_BLOCKED", "Owned demos are disabled because no canonical server origin is configured.", false);
    const targetUrl = new URL(FIXTURE_PATHS[input.demo], trustedOrigin.url);
    if (targetUrl.pathname !== FIXTURE_PATHS[input.demo] || targetUrl.search || targetUrl.hash) {
      throw new SafeFetchError("FETCH_BLOCKED", "Fixture target construction violated its exact-path invariant.", false);
    }
    return { submittedUrl, targetUrl, fixture: input.demo, execution: executionFor(input.demo, false) };
  }
  let targetUrl: URL;
  try {
    targetUrl = new URL(submittedUrl);
  } catch {
    throw new SafeFetchError("INVALID_URL", "Enter an absolute product-page URL.", false);
  }
  return { submittedUrl, targetUrl, fixture: null, execution: executionFor(null, false) };
}

export function markFixtureCartExecuted(plan: AuditPlan, endpoint: URL): AuditExecution {
  const expectedOrigin = plan.targetUrl.origin;
  const trusted =
    plan.fixture === "good" &&
    plan.targetUrl.pathname === FIXTURE_PATHS.good &&
    !plan.targetUrl.search &&
    endpoint.origin === expectedOrigin &&
    endpoint.pathname === "/fixtures/cart" &&
    !endpoint.search &&
    !endpoint.hash;
  if (!trusted) throw new SafeFetchError("FETCH_BLOCKED", "Fixture execution invariant rejected the cart target.", false);
  return executionFor("good", true);
}

export function isOwnedFixturePlan(plan: AuditPlan): boolean {
  return Boolean(plan.fixture && plan.targetUrl.pathname === FIXTURE_PATHS[plan.fixture] && !plan.targetUrl.search && !plan.targetUrl.hash);
}
