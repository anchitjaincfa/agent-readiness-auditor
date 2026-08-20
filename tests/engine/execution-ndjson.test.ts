import { describe, expect, it } from "vitest";

import { deriveAuditPlan, markFixtureCartExecuted } from "@/lib/audit/execution";
import { NdjsonTerminalWriter } from "@/lib/audit/ndjson";
import { hasValidBrowserOrigin } from "@/lib/audit/rate-limit";
import { trustedOriginFromEnv } from "@/lib/audit/trusted-origin";

const trustedOrigin = trustedOriginFromEnv({ NEXT_PUBLIC_SITE_URL: "https://auditor.example", NODE_ENV: "production" });

describe("execution trust invariants", () => {
  it("ignores a submitted demo URL and constructs the exact server-origin fixture path", () => {
    const plan = deriveAuditPlan(trustedOrigin, { url: "https://attacker.example/fixtures/good?regressed=1", demo: "good" });
    expect(plan.targetUrl.href).toBe("https://auditor.example/fixtures/good");
    expect(plan.execution).toMatchObject({ kind: "owned-fixture", qualifier: "inferred", verifiedBy: "server-route-allowlist" });
  });

  it("never trusts a submitted fixture-looking external URL", () => {
    const plan = deriveAuditPlan(trustedOrigin, { url: "https://auditor.example/fixtures/good?regressed=1" });
    expect(plan.fixture).toBeNull();
    expect(plan.execution).toMatchObject({ kind: "inferred", qualifier: "inferred", mutationPolicy: "read-only" });
  });

  it("marks execution only for good fixture to the exact cart endpoint", () => {
    const good = deriveAuditPlan(trustedOrigin, { url: "ignored", demo: "good" });
    expect(markFixtureCartExecuted(good, new URL("https://auditor.example/fixtures/cart"))).toMatchObject({ qualifier: "executed" });
    const broken = deriveAuditPlan(trustedOrigin, { url: "ignored", demo: "broken" });
    expect(() => markFixtureCartExecuted(broken, new URL("https://auditor.example/fixtures/cart"))).toThrow(/invariant/);
    expect(() => markFixtureCartExecuted(good, new URL("https://evil.example/fixtures/cart"))).toThrow(/invariant/);
    expect(() => markFixtureCartExecuted(good, new URL("https://auditor.example/fixtures/cart?trust=1"))).toThrow(/invariant/);
  });
});

describe("API protocol guards", () => {
  it("allows command-line requests without Origin but blocks cross-origin browsers", () => {
    expect(hasValidBrowserOrigin(new Request("https://attacker.example/api/audit"), trustedOrigin)).toBe(true);
    expect(hasValidBrowserOrigin(new Request("https://attacker.example/api/audit", { headers: { origin: "https://auditor.example" } }), trustedOrigin)).toBe(true);
    expect(hasValidBrowserOrigin(new Request("https://auditor.example/api/audit", { headers: { origin: "https://evil.example" } }), trustedOrigin)).toBe(false);
  });

  it("writes exactly one terminal NDJSON event and rejects anything afterward", () => {
    const lines: string[] = [];
    let closes = 0;
    const writer = new NdjsonTerminalWriter((line) => lines.push(line), () => { closes += 1; });
    writer.write({ type: "error", error: { code: "TIMEOUT", message: "deadline", recoverable: true } });
    expect(() => writer.write({ type: "error", error: { code: "INTERNAL", message: "late", recoverable: true } })).toThrow(/terminal invariant/);
    writer.finish();
    writer.finish();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({ type: "error" });
    expect(closes).toBe(1);
  });

  it("absorbs enqueue and close races after a client disconnect", () => {
    let closes = 0;
    const writer = new NdjsonTerminalWriter(() => { throw new Error("disconnected"); }, () => { closes += 1; });
    expect(writer.write({ type: "error", error: { code: "TIMEOUT", message: "late", recoverable: true } })).toBe(false);
    expect(() => writer.finish()).not.toThrow();
    expect(closes).toBe(0);
  });

  it("adds a fallback terminal error if a producer exits early", () => {
    const lines: string[] = [];
    const writer = new NdjsonTerminalWriter((line) => lines.push(line), () => undefined);
    writer.finish();
    expect(JSON.parse(lines[0])).toMatchObject({ type: "error", error: { code: "INTERNAL" } });
  });
});
