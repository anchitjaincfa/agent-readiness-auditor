import { describe, expect, it } from "vitest";
import type { AuditResult } from "@/types/audit";
import { isAuditResult } from "@/lib/storage/audit-history";

const brokenOwnedFixture = {
  schemaVersion: "1.0.0",
  id: "fixture-broken",
  createdAt: "2026-08-20T00:00:00.000Z",
  status: "partial",
  execution: {
    kind: "owned-fixture",
    qualifier: "inferred",
    mutationPolicy: "fixture-only",
    verifiedBy: "server-route-allowlist",
    statement: "Owned fixture was observed, but cart execution was unavailable.",
  },
  verdict: "Some agent journeys remain blocked.",
  target: {
    submittedUrl: "https://example.test/fixtures/broken",
    finalUrl: "https://example.test/fixtures/broken",
    hostname: "example.test",
    pageTitle: "Broken fixture",
    platform: "custom",
  },
  coverage: {
    plannedChecks: 1,
    completedChecks: 1,
    skippedChecks: [],
    confidence: "medium",
  },
  scores: [],
  fields: [],
  journeys: [],
  findings: [],
  evidence: [],
  trace: [],
  limitations: { statements: [] },
} satisfies AuditResult;

describe("isAuditResult execution tuples", () => {
  it("accepts an allowlisted owned fixture whose outcome remains inferred", () => {
    expect(isAuditResult(brokenOwnedFixture)).toBe(true);
  });

  it("rejects an executed label without allowlist verification", () => {
    expect(
      isAuditResult({
        ...brokenOwnedFixture,
        execution: {
          ...brokenOwnedFixture.execution,
          qualifier: "executed",
          verifiedBy: "none",
        },
      }),
    ).toBe(false);
  });

  it("rejects an executed label on a generic read-only target", () => {
    expect(
      isAuditResult({
        ...brokenOwnedFixture,
        execution: {
          kind: "inferred",
          qualifier: "executed",
          mutationPolicy: "read-only",
          verifiedBy: "none",
          statement: "Spoofed execution claim.",
        },
      }),
    ).toBe(false);
  });
});
