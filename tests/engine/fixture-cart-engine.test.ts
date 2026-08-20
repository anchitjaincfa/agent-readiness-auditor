import { describe, expect, it } from "vitest";

import { runAudit } from "@/lib/audit/engine";
import { deriveAuditPlan, OWNED_FIXTURE_CART_LINE, ownedFixtureCartBody } from "@/lib/audit/execution";
import { trustedOriginFromEnv } from "@/lib/audit/trusted-origin";
import type { DnsResolver, SafeTransport } from "@/lib/fetch/safe-fetch";

const FIXTURE_HTML = `<!doctype html><html><head><title>Northstar Meridian Field Pack</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Meridian Field Pack","sku":"NS-MFP-24-SAGE","offers":{"@type":"Offer","price":"148.00","priceCurrency":"USD","availability":"https://schema.org/InStock"}}</script>
</head><body><main><h1>Meridian Field Pack</h1><form action="/fixtures/cart" method="post">
<select name="variant"><option value="alpine-sage">Alpine Sage</option></select>
<input name="quantity" type="number" value="1"><button type="submit">Add Meridian Field Pack to cart</button>
</form></main></body></html>`;

const publicResolver: DnsResolver = async () => [{ address: "93.184.216.34", family: 4 }];

describe("owned fixture cart contract", () => {
  it("uses the exact content-route line contract through the real audit engine", async () => {
    expect(OWNED_FIXTURE_CART_LINE).toEqual({ sku: "NS-MFP-24-SAGE", variant: "alpine-sage", quantity: "1" });
    expect(ownedFixtureCartBody()).toBe("sku=NS-MFP-24-SAGE&variant=alpine-sage&quantity=1");

    const trustedOrigin = trustedOriginFromEnv({ NEXT_PUBLIC_SITE_URL: "https://auditor.example", NODE_ENV: "production" });
    if (!trustedOrigin) throw new Error("test canonical origin was rejected");
    const plan = deriveAuditPlan(trustedOrigin, { url: "ignored", demo: "good" });
    const controller = new AbortController();
    let observedCartBody: string | undefined;
    const transport: SafeTransport = async (target, init) => {
      expect(init.signal).toBe(controller.signal);
      if (init.method === "POST") {
        observedCartBody = init.body;
        const line = new URLSearchParams(init.body);
        const accepted =
          line.get("sku") === "NS-MFP-24-SAGE"
          && line.get("variant") === "alpine-sage"
          && line.get("quantity") === "1";
        return {
          status: accepted ? 200 : 400,
          headers: { "content-type": "application/json" },
          body: Buffer.from(JSON.stringify({ ok: accepted })),
        };
      }
      expect(target.url.pathname).toBe("/fixtures/good");
      return { status: 200, headers: { "content-type": "text/html" }, body: Buffer.from(FIXTURE_HTML) };
    };

    const result = await runAudit(plan, () => undefined, { resolver: publicResolver, transport, signal: controller.signal });
    expect(observedCartBody).toBe(ownedFixtureCartBody());
    expect(result.fields.find((field) => field.key === "addToCart")).toMatchObject({ present: true, visibility: "machine-readable" });
    expect(result.findings.some((finding) => finding.id === "blocked-cart")).toBe(false);
    expect(result.execution).toMatchObject({ kind: "owned-fixture", qualifier: "executed" });
    expect(result.evidence.some((item) => item.source === "fixture-execution")).toBe(true);
  });
});
