import { load, type CheerioAPI } from "cheerio";

import type { AuditTarget, Evidence, ExtractedField } from "@/types/audit";
import { SafeFetchError } from "@/lib/fetch/errors";

const MAX_HTML_BYTES = 1_250_000;
const MAX_DOM_NODES = 6_000;
const MAX_JSON_LD_BYTES = 256_000;
const MAX_JSON_DEPTH = 14;
const MAX_JSON_NODES = 2_500;
const FIELD_KEYS = [
  "name", "description", "brand", "sku", "price", "currency", "availability", "canonical", "image",
  "shipping", "returns", "rating", "reviewCount", "variant", "giftMessage", "quantity", "addToCart",
] as const;

type FieldKey = (typeof FIELD_KEYS)[number];
type FieldValue = string | number | boolean | null;

interface Candidate {
  value: FieldValue;
  confidence: "high" | "medium" | "low";
  visibility: ExtractedField["visibility"];
  evidenceId: string;
  priority: number;
}

export interface ParsedProduct {
  title: string | null;
  platform: AuditTarget["platform"];
  fields: ExtractedField[];
  evidence: Evidence[];
  cartAction: string | null;
  jsonLdProductFound: boolean;
  parseWarnings: string[];
}

function excerpt(value: unknown, max = 240): string {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  return normalized.length > max ? `${normalized.slice(0, max - 1)}…` : normalized;
}

function boundedJson(text: string): unknown {
  if (Buffer.byteLength(text) > MAX_JSON_LD_BYTES) throw new Error("JSON exceeds byte limit");
  const value: unknown = JSON.parse(text);
  let nodes = 0;
  const visit = (node: unknown, depth: number): void => {
    nodes += 1;
    if (nodes > MAX_JSON_NODES) throw new Error("JSON exceeds node limit");
    if (depth > MAX_JSON_DEPTH) throw new Error("JSON exceeds depth limit");
    if (Array.isArray(node)) node.forEach((entry) => visit(entry, depth + 1));
    else if (node && typeof node === "object") Object.values(node as Record<string, unknown>).forEach((entry) => visit(entry, depth + 1));
  };
  visit(value, 0);
  return value;
}

export function parseBoundedJsonForTest(text: string): unknown {
  return boundedJson(text);
}

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function typeIncludes(node: Record<string, unknown>, expected: string): boolean {
  const type = node["@type"];
  return type === expected || (Array.isArray(type) && type.includes(expected));
}

function findTyped(root: unknown, expected: string): Record<string, unknown> | null {
  const queue: unknown[] = [root];
  let seen = 0;
  while (queue.length && seen < MAX_JSON_NODES) {
    const value = queue.shift();
    seen += 1;
    if (Array.isArray(value)) queue.push(...value);
    else {
      const object = objectValue(value);
      if (!object) continue;
      if (typeIncludes(object, expected)) return object;
      queue.push(...Object.values(object));
    }
  }
  return null;
}

function scalar(value: unknown): string | number | boolean | null {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  const object = objectValue(value);
  if (object && typeof object.name === "string") return object.name;
  return null;
}

function firstObject(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return objectValue(value[0]);
  return objectValue(value);
}

function humanText($: CheerioAPI, selectors: string): string | null {
  const text = excerpt($(selectors).first().text());
  return text || null;
}

function isExplicitCartButtonLabel(value: string): boolean {
  const label = value.replace(/\s+/g, " ").trim();
  if (!label || label.length > 96) return false;
  if (/^buy now$/i.test(label)) return true;

  const tokens = label.split(" ");
  if (tokens.length < 3 || tokens.length > 12) return false;
  const descriptor = tokens.slice(1, -2).join(" ");
  return tokens[0].toLowerCase() === "add"
    && tokens.at(-2)?.toLowerCase() === "to"
    && /^(?:cart|bag)$/i.test(tokens.at(-1) ?? "")
    && descriptor.length <= 80;
}

export function parseProductHtml(html: string, pageUrl: string, fetchedAt = new Date().toISOString(), status = 200): ParsedProduct {
  if (Buffer.byteLength(html) > MAX_HTML_BYTES) throw new SafeFetchError("TOO_LARGE", "HTML exceeded the parser byte limit.");
  const $ = load(html, { xml: false });
  if ($("*").length > MAX_DOM_NODES) throw new SafeFetchError("TOO_LARGE", "HTML exceeded the parser node limit.");

  const evidence: Evidence[] = [];
  const candidates = new Map<FieldKey, Candidate>();
  const parseWarnings: string[] = [];
  const addEvidence = (source: Evidence["source"], value: unknown, selector: string, note?: string): string => {
    const id = `ev-${evidence.length + 1}`;
    evidence.push({ id, source, url: pageUrl, excerpt: excerpt(value) || "present", fetchedAt, httpStatus: status, selector, note });
    return id;
  };
  const offerCandidate = (
    key: FieldKey,
    value: unknown,
    source: Evidence["source"],
    selector: string,
    priority: number,
    visibility: ExtractedField["visibility"] = "machine-readable",
    confidence: Candidate["confidence"] = "high",
  ): void => {
    const normalized = scalar(value);
    if (normalized === null || normalized === "") return;
    const current = candidates.get(key);
    if (current && current.priority >= priority) return;
    const evidenceId = addEvidence(source, normalized, selector);
    candidates.set(key, { value: normalized, evidenceId, priority, visibility, confidence });
  };

  let jsonLdProductFound = false;
  $("script[type='application/ld+json']").slice(0, 12).each((index, element) => {
    const text = $(element).text().trim();
    if (!text) return;
    try {
      const root = boundedJson(text);
      const product = findTyped(root, "Product");
      if (!product) return;
      jsonLdProductFound = true;
      const selector = `script[type='application/ld+json']:eq(${index})`;
      const offer = firstObject(product.offers);
      const rating = firstObject(product.aggregateRating);
      offerCandidate("name", product.name, "json-ld", selector, 100);
      offerCandidate("description", product.description, "json-ld", selector, 100);
      offerCandidate("brand", product.brand, "json-ld", selector, 100);
      offerCandidate("sku", product.sku, "json-ld", selector, 100);
      offerCandidate("image", Array.isArray(product.image) ? product.image[0] : product.image, "json-ld", selector, 100);
      if (offer) {
        offerCandidate("price", offer.price ?? firstObject(offer.priceSpecification)?.price, "json-ld", selector, 100);
        offerCandidate("currency", offer.priceCurrency ?? firstObject(offer.priceSpecification)?.priceCurrency, "json-ld", selector, 100);
        offerCandidate("availability", offer.availability, "json-ld", selector, 100);
        if (offer.shippingDetails) offerCandidate("shipping", true, "json-ld", selector, 100);
        if (offer.hasMerchantReturnPolicy) offerCandidate("returns", true, "json-ld", selector, 100);
      }
      if (product.hasMerchantReturnPolicy) offerCandidate("returns", true, "json-ld", selector, 100);
      if (rating) {
        offerCandidate("rating", rating.ratingValue, "json-ld", selector, 100);
        offerCandidate("reviewCount", rating.reviewCount ?? rating.ratingCount, "json-ld", selector, 100);
      }
    } catch {
      parseWarnings.push(`Ignored JSON-LD block ${index + 1} because it was invalid or exceeded parser limits.`);
    }
  });

  const metaMap: Record<string, FieldKey> = {
    "og:title": "name", "og:description": "description", "og:image": "image",
    "product:price:amount": "price", "product:price:currency": "currency", "product:availability": "availability",
  };
  for (const [property, key] of Object.entries(metaMap)) {
    const content = $(`meta[property='${property}']`).attr("content") ?? $(`meta[name='${property}']`).attr("content");
    offerCandidate(key, content, "open-graph", `meta[property='${property}']`, 80, "machine-readable", "high");
  }
  offerCandidate("description", $("meta[name='description']").attr("content"), "html", "meta[name='description']", 70, "machine-readable", "high");
  offerCandidate("canonical", $("link[rel='canonical']").attr("href"), "html", "link[rel='canonical']", 90, "machine-readable", "high");

  const itemProps: Array<[FieldKey, string]> = [
    ["name", "name"], ["description", "description"], ["brand", "brand"], ["sku", "sku"], ["price", "price"],
    ["currency", "priceCurrency"], ["availability", "availability"], ["image", "image"],
  ];
  for (const [key, property] of itemProps) {
    const element = $(`[itemprop='${property}']`).first();
    offerCandidate(key, element.attr("content") ?? element.attr("href") ?? element.text(), "html", `[itemprop='${property}']`, 75, "machine-readable", "high");
  }

  offerCandidate("name", humanText($, "main h1, article h1, h1"), "html", "h1", 30, "human-only", "medium");
  offerCandidate("description", humanText($, "[data-product-description], .product-description, article p"), "html", "visible description", 25, "human-only", "low");
  offerCandidate("price", humanText($, "[data-price], .price, .product-price"), "html", "visible price", 25, "human-only", "low");
  offerCandidate("brand", humanText($, "[data-brand], .brand"), "html", "visible brand", 25, "human-only", "low");
  offerCandidate("sku", humanText($, "[data-sku], .sku"), "html", "visible SKU", 25, "human-only", "low");

  const visible = excerpt($("main, article, body").first().text(), 10_000);
  if (/\b(in stock|out of stock|sold out|backorder)/i.test(visible)) {
    offerCandidate("availability", visible.match(/\b(in stock|out of stock|sold out|backorder)/i)?.[0], "html", "visible stock text", 20, "ambiguous", "low");
  }
  const shippingText = visible.match(/(?:ships?|shipping|delivery)[^.!?]{0,120}/i)?.[0];
  if (shippingText) offerCandidate("shipping", shippingText, "html", "visible shipping text", 35, "human-only", "medium");
  const returnLink = $("a").filter((_index, element) => /return/i.test($(element).text())).first();
  if (returnLink.length) offerCandidate("returns", returnLink.attr("href") ?? returnLink.text(), "html", "returns link", 45, "human-only", "medium");
  const ratingText = visible.match(/([0-5](?:\.\d)?)\s*(?:stars?|\/\s*5)/i)?.[1];
  if (ratingText) offerCandidate("rating", ratingText, "html", "visible rating", 35, "human-only", "medium");
  const reviewText = visible.match(/(\d[\d,]*)\s+(?:customer\s+)?reviews?/i)?.[1];
  if (reviewText) offerCandidate("reviewCount", reviewText.replace(/,/g, ""), "html", "visible review count", 35, "human-only", "medium");

  const variant = $("select[name*='variant' i], select[name*='option' i], input[name*='variant' i]").first();
  if (variant.length) offerCandidate("variant", variant.attr("name") ?? true, "html", "variant control", 55, "machine-readable", "high");
  const gift = $("input[name*='gift' i], textarea[name*='gift' i], [data-gift-message]").first();
  if (gift.length || /gift message/i.test(visible)) offerCandidate("giftMessage", true, "html", "gift message control", gift.length ? 55 : 30, gift.length ? "machine-readable" : "human-only", "medium");
  const quantity = $("input[name='quantity'], select[name='quantity']").first();
  if (quantity.length) offerCandidate("quantity", true, "html", "quantity control", 55, "machine-readable", "high");
  const cartForm = $("form[action]").filter((_index, element) => /cart|checkout/i.test($(element).attr("action") ?? "")).first();
  const cartButton = $("button, input[type=submit]").filter((_index, element) => {
    const control = $(element);
    const ariaLabel = control.attr("aria-label")?.trim();
    const label = ariaLabel || control.text() || control.attr("value") || "";
    return isExplicitCartButtonLabel(label);
  }).first();
  if (cartForm.length && cartButton.length) offerCandidate("addToCart", true, "html", "explicit cart form", 70, "machine-readable", "high");
  else if (cartButton.length) offerCandidate("addToCart", true, "html", "unbound cart-like button", 20, "ambiguous", "low");

  const labels: Record<FieldKey, string> = {
    name: "Product name", description: "Description", brand: "Brand", sku: "SKU", price: "Price", currency: "Currency",
    availability: "Availability", canonical: "Canonical URL", image: "Product image", shipping: "Shipping details",
    returns: "Return policy", rating: "Aggregate rating", reviewCount: "Review count", variant: "Variant selector",
    giftMessage: "Gift message option", quantity: "Quantity control", addToCart: "Add-to-cart action",
  };
  const fields: ExtractedField[] = FIELD_KEYS.map((key) => {
    const candidate = candidates.get(key);
    return {
      key,
      label: labels[key],
      value: candidate?.value ?? null,
      present: Boolean(candidate),
      confidence: candidate?.confidence ?? "low",
      visibility: candidate?.visibility ?? "missing",
      evidenceIds: candidate ? [candidate.evidenceId] : [],
    };
  });

  const generator = String($("meta[name='generator']").attr("content") ?? "").toLowerCase();
  const source = html.toLowerCase();
  const platform: AuditTarget["platform"] = generator.includes("woocommerce") || source.includes("woocommerce")
    ? "woocommerce"
    : source.includes("cdn.shopify.com") || source.includes("shopify-section") || source.includes("shopify-payment-button")
      ? "shopify"
      : jsonLdProductFound || cartForm.length ? "custom" : "unknown";

  return {
    title: excerpt($("title").first().text()) || (candidates.get("name")?.value as string | undefined) || null,
    platform,
    fields,
    evidence,
    cartAction: cartForm.attr("action") ?? null,
    jsonLdProductFound,
    parseWarnings,
  };
}

export function mergeShopifyProducts(parsed: ParsedProduct, json: string, endpointUrl: string, fetchedAt = new Date().toISOString()): ParsedProduct {
  let root: unknown;
  try {
    root = boundedJson(json);
  } catch {
    return { ...parsed, parseWarnings: [...parsed.parseWarnings, "The optional Shopify product feed was invalid or exceeded parser limits."] };
  }
  const object = objectValue(root);
  const product = object && Array.isArray(object.products) ? objectValue(object.products[0]) : null;
  if (!product) return parsed;
  const fields = parsed.fields.map((field) => ({ ...field, evidenceIds: [...field.evidenceIds] }));
  const evidence = [...parsed.evidence];
  const add = (key: FieldKey, value: unknown): void => {
    const field = fields.find((entry) => entry.key === key);
    const normalized = scalar(value);
    if (!field || normalized === null || field.visibility === "machine-readable") return;
    const id = `ev-${evidence.length + 1}`;
    evidence.push({ id, source: "shopify-json", url: endpointUrl, excerpt: excerpt(normalized), fetchedAt, selector: "products[0]" });
    Object.assign(field, { value: normalized, present: true, confidence: "high", visibility: "machine-readable", evidenceIds: [id] });
  };
  add("name", product.title);
  add("description", product.body_html ? excerpt(product.body_html) : null);
  add("brand", product.vendor);
  const variant = Array.isArray(product.variants) ? objectValue(product.variants[0]) : null;
  if (variant) {
    add("price", variant.price);
    add("sku", variant.sku);
    add("availability", variant.available);
    add("variant", variant.title);
  }
  return { ...parsed, fields, evidence };
}
