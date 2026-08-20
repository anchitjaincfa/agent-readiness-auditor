import { describe, expect, it } from "vitest";

import { parseBoundedJsonForTest, parseProductHtml } from "@/lib/parsers/product";
import { buildFindings, scoreAudit } from "@/lib/scoring/score";

const GOOD_HTML = `<!doctype html>
<html><head>
<title>Northstar Trail Pack</title>
<link rel="canonical" href="https://northstar.example/products/trail-pack">
<meta property="og:title" content="Northstar Trail Pack">
<meta property="product:price:amount" content="129.00">
<meta property="product:price:currency" content="USD">
<meta property="product:availability" content="in stock">
<script type="application/ld+json">{
  "@context":"https://schema.org","@type":"Product","name":"Northstar Trail Pack",
  "description":"Weatherproof 28L day pack","brand":{"@type":"Brand","name":"Northstar Supply"},
  "sku":"NS-TP-28","image":"https://northstar.example/pack.jpg",
  "aggregateRating":{"@type":"AggregateRating","ratingValue":4.8,"reviewCount":247},
  "offers":{"@type":"Offer","price":"129.00","priceCurrency":"USD","availability":"https://schema.org/InStock",
    "shippingDetails":{"@type":"OfferShippingDetails"},"hasMerchantReturnPolicy":{"@type":"MerchantReturnPolicy"}}
}</script></head><body><main><h1>Northstar Trail Pack</h1>
<p data-product-description>Weatherproof 28L day pack.</p>
<p>Orders before 2 PM ship today. 247 reviews.</p><a href="/returns">30-day returns</a>
<form action="/fixtures/cart" method="post">
<label>Size<select name="variant"><option>28L</option></select></label>
<label>Quantity<input name="quantity" type="number" value="1"></label>
<label>Gift message<textarea name="gift_message"></textarea></label>
<button type="submit">Add Meridian Field Pack to cart</button></form></main></body></html>`;

const BROKEN_HTML = `<!doctype html><html><head><title>Fogline Goods</title></head><body><main>
<h1>Drift Pullover</h1><div class="price">Maybe $64</div><div>Choose Large</div>
<p>In stock, but another label says sold out. Delivery details available later.</p>
<button>Continue</button></main></body></html>`;

describe("bounded product parsing and scoring", () => {
  it("caps JSON-LD depth and node count", () => {
    let deep: unknown = "leaf";
    for (let index = 0; index < 20; index += 1) deep = { child: deep };
    expect(() => parseBoundedJsonForTest(JSON.stringify(deep))).toThrow(/depth limit/);
    expect(() => parseBoundedJsonForTest(JSON.stringify(Array.from({ length: 2_600 }, () => null)))).toThrow(/node limit/);
  });

  it("scores the contract-complete good fixture at least 85 on both scores", () => {
    const parsed = parseProductHtml(GOOD_HTML, "https://northstar.example/fixtures/good", "2026-08-19T00:00:00.000Z");
    const scores = scoreAudit(parsed.fields, parsed.jsonLdProductFound, "high");
    expect(parsed.jsonLdProductFound).toBe(true);
    expect(parsed.cartAction).toBe("/fixtures/cart");
    expect(parsed.fields.find((field) => field.key === "addToCart")).toMatchObject({ present: true, visibility: "machine-readable" });
    expect(scores.map((score) => score.value)).toEqual(expect.arrayContaining([expect.any(Number), expect.any(Number)]));
    for (const score of scores) expect(score.value).toBeGreaterThanOrEqual(85);
    expect(buildFindings(parsed.fields, parsed.evidence, parsed.jsonLdProductFound).some((finding) => finding.severity === "critical")).toBe(false);
  });

  it("scores the broken fixture below 55 with evidence-backed cross-category findings", () => {
    const parsed = parseProductHtml(BROKEN_HTML, "https://fogline.example/fixtures/broken", "2026-08-19T00:00:00.000Z");
    const scores = scoreAudit(parsed.fields, parsed.jsonLdProductFound, "medium");
    const findings = buildFindings(parsed.fields, parsed.evidence, parsed.jsonLdProductFound);
    for (const score of scores) expect(score.value).toBeLessThan(55);
    expect(parsed.fields.find((field) => field.key === "addToCart")?.present).toBe(false);
    expect(findings.some((finding) => finding.id === "blocked-cart")).toBe(true);
    expect(findings.length).toBeGreaterThanOrEqual(6);
    expect(new Set(findings.map((finding) => finding.category))).toEqual(new Set(["comprehension", "transaction", "reachability", "trust", "semantics"]));
    expect(findings.find((finding) => finding.id === "missing-product-jsonld")?.fix?.code).toContain('"@type": "Product"');
  });

  it("uses a nonempty accessible label and falls back from an empty one", () => {
    const emptyAria = parseProductHtml(
      `<html><body><form action="/cart"><button type="submit" aria-label="">Add to cart</button></form></body></html>`,
      "https://example.com/product",
    );
    const accessibleName = parseProductHtml(
      `<html><body><form action="/cart"><button type="submit" aria-label="Add Meridian Field Pack to bag">Continue</button></form></body></html>`,
      "https://example.com/product",
    );
    expect(emptyAria.fields.find((field) => field.key === "addToCart")?.present).toBe(true);
    expect(accessibleName.fields.find((field) => field.key === "addToCart")?.present).toBe(true);
  });

  it.each([
    "Continue",
    "Add Meridian Field Pack to wishlist",
    "Add one two three four five six seven eight nine ten to cart",
  ])("does not promote ambiguous or unbounded button label %s", (label) => {
    const parsed = parseProductHtml(`<html><body><form action="/cart"><button type="submit">${label}</button></form></body></html>`, "https://example.com/product");
    expect(parsed.fields.find((field) => field.key === "addToCart")?.present).toBe(false);
  });

  it("suppresses headline values when evidence confidence is insufficient", () => {
    const parsed = parseProductHtml("<html><body><button>Continue</button></body></html>", "https://example.com/product");
    expect(scoreAudit(parsed.fields, false, "insufficient").every((score) => score.value === null)).toBe(true);
  });
});
