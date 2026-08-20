import type {
  AgentJourney,
  AuditExecution,
  AuditScore,
  CheckStatus,
  Evidence,
  ExtractedField,
  Finding,
  FindingClassification,
  ScoreComponent,
} from "@/types/audit";

interface WeightedField {
  key: string;
  weight: number;
}

function byKey(fields: ExtractedField[]): Map<string, ExtractedField> {
  return new Map(fields.map((field) => [field.key, field]));
}

function evidenceFor(fields: Map<string, ExtractedField>, keys: string[]): string[] {
  return [...new Set(keys.flatMap((key) => fields.get(key)?.evidenceIds ?? []))];
}

function fieldRatio(field: ExtractedField | undefined): number {
  if (!field?.present) return 0;
  if (field.visibility === "machine-readable") return field.confidence === "high" ? 1 : field.confidence === "medium" ? 0.85 : 0.65;
  if (field.visibility === "human-only") return 0.4;
  if (field.visibility === "ambiguous") return 0.15;
  return 0;
}

function component(id: string, label: string, maxPoints: number, requirements: WeightedField[], fields: Map<string, ExtractedField>): ScoreComponent {
  const totalWeight = requirements.reduce((sum, entry) => sum + entry.weight, 0);
  const ratio = requirements.reduce((sum, entry) => sum + entry.weight * fieldRatio(fields.get(entry.key)), 0) / totalWeight;
  const points = Math.round(maxPoints * ratio);
  const status: CheckStatus = ratio >= 0.85 ? "pass" : ratio >= 0.45 ? "warn" : "fail";
  const missing = requirements.filter((entry) => fieldRatio(fields.get(entry.key)) < 0.5).map((entry) => fields.get(entry.key)?.label ?? entry.key);
  return {
    id,
    label,
    points,
    maxPoints,
    status,
    explanation: missing.length ? `Weak or missing: ${missing.join(", ")}.` : "Required facts are explicit and machine-readable.",
    evidenceIds: evidenceFor(fields, requirements.map((entry) => entry.key)),
  };
}

export function scoreAudit(fieldsInput: ExtractedField[], jsonLdProductFound: boolean, confidence: "high" | "medium" | "insufficient"): AuditScore[] {
  const fields = byKey(fieldsInput);
  const machineComponents = [
    component("identity", "Product identity", 20, [{ key: "name", weight: 3 }, { key: "brand", weight: 2 }, { key: "sku", weight: 2 }], fields),
    component("content", "Descriptive content", 15, [{ key: "description", weight: 2 }, { key: "image", weight: 1 }], fields),
    component("offer", "Offer facts", 25, [{ key: "price", weight: 2 }, { key: "currency", weight: 1 }, { key: "availability", weight: 2 }], fields),
    component("discovery", "Canonical semantics", 20, [{ key: "canonical", weight: 2 }, { key: "name", weight: 1 }, { key: "price", weight: 1 }], fields),
    component("trust", "Trust facts", 20, [{ key: "rating", weight: 1 }, { key: "reviewCount", weight: 1 }, { key: "shipping", weight: 1 }, { key: "returns", weight: 1 }], fields),
  ];
  if (!jsonLdProductFound) {
    const discovery = machineComponents.find((entry) => entry.id === "discovery");
    if (discovery) {
      discovery.points = Math.min(discovery.points, 8);
      discovery.status = "fail";
      discovery.explanation = "No bounded Product JSON-LD object was recovered.";
    }
  }
  const transactionComponents = [
    component("offer-ready", "Purchasable offer", 25, [{ key: "price", weight: 2 }, { key: "currency", weight: 1 }, { key: "availability", weight: 2 }], fields),
    component("selection", "Selection controls", 15, [{ key: "variant", weight: 2 }, { key: "quantity", weight: 1 }], fields),
    component("cart", "Cart action", 25, [{ key: "addToCart", weight: 1 }], fields),
    component("fulfillment", "Fulfillment and returns", 20, [{ key: "shipping", weight: 1 }, { key: "returns", weight: 1 }], fields),
    component("buyer-confidence", "Buyer confidence", 15, [{ key: "rating", weight: 1 }, { key: "reviewCount", weight: 1 }, { key: "giftMessage", weight: 1 }], fields),
  ];
  const makeScore = (id: AuditScore["id"], label: string, components: ScoreComponent[]): AuditScore => ({
    id,
    label,
    value: confidence === "insufficient" ? null : components.reduce((sum, entry) => sum + entry.points, 0),
    maxValue: 100,
    components,
  });
  return [
    makeScore("machine-comprehension", "Machine comprehension", machineComponents),
    makeScore("transaction-readiness", "Transaction readiness", transactionComponents),
  ];
}

interface JourneyDefinition {
  id: AgentJourney["id"];
  label: string;
  intent: string;
  keys: string[];
  steps: Array<{ label: string; keys: string[] }>;
}

const JOURNEYS: JourneyDefinition[] = [
  {
    id: "researcher",
    label: "Researcher",
    intent: "Identify the product, compare facts, and assess trust before recommending it.",
    keys: ["name", "description", "brand", "sku", "price", "currency", "availability", "canonical", "image", "rating", "reviewCount"],
    steps: [
      { label: "Identify the product", keys: ["name", "brand", "sku"] },
      { label: "Understand the offer", keys: ["description", "image", "price", "currency", "availability"] },
      { label: "Validate authority and trust", keys: ["canonical", "rating", "reviewCount"] },
    ],
  },
  {
    id: "gift-buyer",
    label: "Gift buyer",
    intent: "Choose an appropriate variant, confirm delivery and returns, and include a gift message.",
    keys: ["name", "price", "currency", "availability", "variant", "shipping", "returns", "giftMessage"],
    steps: [
      { label: "Choose the product", keys: ["name", "price", "currency"] },
      { label: "Confirm fit and delivery", keys: ["availability", "variant", "shipping", "returns"] },
      { label: "Personalize the gift", keys: ["giftMessage"] },
    ],
  },
  {
    id: "decisive-mobile",
    label: "Decisive mobile buyer",
    intent: "Verify the offer and reach an explicit cart action with minimal ambiguity.",
    keys: ["name", "price", "currency", "availability", "variant", "quantity", "addToCart"],
    steps: [
      { label: "Verify offer", keys: ["name", "price", "currency", "availability"] },
      { label: "Select purchase", keys: ["variant", "quantity"] },
      { label: "Reach cart action", keys: ["addToCart"] },
    ],
  },
];

export function buildJourneys(fieldsInput: ExtractedField[], execution: AuditExecution): AgentJourney[] {
  const fields = byKey(fieldsInput);
  return JOURNEYS.map((definition) => {
    const recovered = definition.keys.filter((key) => (fields.get(key)?.present ?? false));
    const strong = definition.keys.filter((key) => fieldRatio(fields.get(key)) >= 0.5);
    const ratio = strong.length / definition.keys.length;
    const status: AgentJourney["status"] = ratio >= 0.8 ? "complete" : ratio >= 0.45 ? "partial" : "blocked";
    return {
      id: definition.id,
      label: definition.label,
      intent: definition.intent,
      status,
      verdict: `${strong.length} of ${definition.keys.length} required facts were explicit. Cart language is ${execution.qualifier}.`,
      requiredFieldKeys: definition.keys,
      recoveredFieldKeys: recovered,
      steps: definition.steps.map((step, index) => {
        const ratios = step.keys.map((key) => fieldRatio(fields.get(key)));
        const average = ratios.reduce((sum, value) => sum + value, 0) / ratios.length;
        const stepStatus: CheckStatus = average >= 0.8 ? "pass" : average >= 0.4 ? "warn" : "fail";
        return {
          id: `${definition.id}-${index + 1}`,
          label: step.label,
          status: stepStatus,
          observation: stepStatus === "pass" ? "Required evidence was explicit." : `Weak or absent: ${step.keys.filter((key) => fieldRatio(fields.get(key)) < 0.5).join(", ")}.`,
          evidenceIds: evidenceFor(fields, step.keys),
        };
      }),
    };
  });
}

const tickets: Record<"schema" | "content" | "commerce" | "interaction", Finding["ticket"]> = {
  schema: { size: "S", hours: "2–4", scope: "Template schema and validation" },
  content: { size: "S", hours: "2–4", scope: "Product content model and template" },
  commerce: { size: "M", hours: "4–8", scope: "Offer, fulfillment, and policy data" },
  interaction: { size: "M", hours: "4–8", scope: "Accessible product-form controls" },
};

export function buildFindings(fieldsInput: ExtractedField[], evidence: Evidence[], jsonLdProductFound: boolean): Finding[] {
  const fields = byKey(fieldsInput);
  const findings: Finding[] = [];
  const fallbackEvidence = evidence[0]?.id ? [evidence[0].id] : [];
  const add = (options: {
    id: string; category: Finding["category"]; classification: FindingClassification; severity: Finding["severity"];
    title: string; summary: string; why: string; recommendation: string; agents: Finding["affectedAgents"];
    keys: string[]; ticket: keyof typeof tickets; fix?: Finding["fix"];
  }): void => {
    findings.push({
      id: options.id,
      category: options.category,
      classification: options.classification,
      severity: options.severity,
      title: options.title,
      summary: options.summary,
      whyItMatters: options.why,
      recommendation: options.recommendation,
      affectedAgents: options.agents,
      ticket: tickets[options.ticket],
      evidenceIds: evidenceFor(fields, options.keys).length ? evidenceFor(fields, options.keys) : fallbackEvidence,
      fix: options.fix,
    });
  };
  if (!jsonLdProductFound) {
    const product = Object.fromEntries(["name", "description", "brand", "sku", "image"].map((key) => [key, fields.get(key)?.value ?? undefined]));
    const offer = Object.fromEntries(["price", "currency", "availability"].map((key) => [key === "currency" ? "priceCurrency" : key, fields.get(key)?.value ?? undefined]));
    add({
      id: "missing-product-jsonld", category: "semantics", classification: "machine-invisible", severity: "high",
      title: "Product JSON-LD is missing", summary: "No bounded schema.org Product object was recovered.",
      why: "Agents must guess how visible text maps to a product and offer.", recommendation: "Add one minimal Product and Offer object, then validate it in CI.",
      agents: ["researcher", "gift-buyer", "decisive-mobile"], keys: ["name", "price"], ticket: "schema",
      fix: { language: "json", title: "Minimal Product JSON-LD repair", operation: "add", code: JSON.stringify({ "@context": "https://schema.org", "@type": "Product", ...product, offers: { "@type": "Offer", ...offer } }, null, 2) },
    });
  }
  const weak = (key: string): boolean => fieldRatio(fields.get(key)) < 0.5;
  if (weak("price") || weak("currency")) add({ id: "ambiguous-price", category: "comprehension", classification: "ambiguous", severity: "high", title: "Price or currency is not explicit", summary: "The offer amount cannot be recovered with reliable currency context.", why: "Buyers cannot compare or approve an ambiguous total.", recommendation: "Expose numeric price and ISO currency in Product Offer JSON-LD and matching meta tags.", agents: ["researcher", "gift-buyer", "decisive-mobile"], keys: ["price", "currency"], ticket: "commerce" });
  if (weak("canonical")) add({ id: "missing-canonical", category: "reachability", classification: "incomplete", severity: "medium", title: "Canonical product URL is absent", summary: "No canonical link identifies the authoritative product URL.", why: "Agents may cite or revisit a duplicate or campaign URL.", recommendation: "Add a stable, absolute rel=canonical link.", agents: ["researcher"], keys: ["name"], ticket: "schema" });
  if (weak("availability")) add({ id: "unclear-availability", category: "transaction", classification: "ambiguous", severity: "high", title: "Availability is not machine-clear", summary: "Stock state is absent or only ambiguous visible text.", why: "An agent cannot safely recommend a purchase it cannot confirm is available.", recommendation: "Publish schema.org ItemAvailability and keep visible stock copy consistent.", agents: ["gift-buyer", "decisive-mobile"], keys: ["availability"], ticket: "commerce" });
  if (weak("shipping")) add({ id: "missing-shipping", category: "transaction", classification: "incomplete", severity: "high", title: "Shipping promise is incomplete", summary: "No reliable delivery or cutoff evidence was recovered.", why: "Gift and time-sensitive buyers need delivery confidence.", recommendation: "Publish visible cutoff copy and OfferShippingDetails.", agents: ["gift-buyer", "decisive-mobile"], keys: ["shipping"], ticket: "commerce" });
  if (weak("returns")) add({ id: "missing-returns", category: "trust", classification: "incomplete", severity: "medium", title: "Return policy is not recoverable", summary: "The page does not expose a clear return policy link or structured policy.", why: "Returnability materially affects purchase confidence, especially for gifts.", recommendation: "Link the return policy and add MerchantReturnPolicy data.", agents: ["researcher", "gift-buyer"], keys: ["returns"], ticket: "commerce" });
  if (weak("variant")) add({ id: "missing-variant", category: "semantics", classification: "action-blocking", severity: "high", title: "Variant choice is not explicit", summary: "No named variant control was recovered.", why: "An agent cannot bind a chosen option to the purchase action.", recommendation: "Use a labeled select or radio group with stable names and values.", agents: ["gift-buyer", "decisive-mobile"], keys: ["variant"], ticket: "interaction" });
  if (weak("addToCart")) add({ id: "blocked-cart", category: "transaction", classification: "action-blocking", severity: "high", title: "Explicit add-to-cart action is missing", summary: "No unambiguous product form and cart action were recovered.", why: "A buyer journey stops before a safe, attributable action.", recommendation: "Use a labeled form with an explicit add-to-cart submit control.", agents: ["decisive-mobile"], keys: ["addToCart"], ticket: "interaction" });
  if (weak("rating") || weak("reviewCount")) add({ id: "missing-review-proof", category: "trust", classification: "machine-invisible", severity: "medium", title: "Review proof is not machine-readable", summary: "Rating value or review count is missing or ambiguous.", why: "Research agents cannot substantiate buyer confidence.", recommendation: "Expose matching AggregateRating data and visible review counts.", agents: ["researcher", "gift-buyer"], keys: ["rating", "reviewCount"], ticket: "content" });
  if (weak("giftMessage")) add({ id: "missing-gift-option", category: "transaction", classification: "incomplete", severity: "low", title: "Gift-message support is unclear", summary: "No explicit gift message control was recovered.", why: "A gift buyer cannot verify personalization before committing.", recommendation: "Add a labeled gift-message field and document its constraints.", agents: ["gift-buyer"], keys: ["giftMessage"], ticket: "interaction" });
  return findings;
}
