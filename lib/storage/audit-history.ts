import type { AuditResult } from "@/types/audit";

const HISTORY_KEY = "agentlens.audit-history.v1";
const BRAND_KEY = "agentlens.agency-brand.v1";
const MAX_ITEMS = 12;

export interface StoredAudit {
  localId: string;
  savedAt: string;
  result: AuditResult;
}

export interface AgencyBrand {
  name: string;
  accent: string;
  logoUrl: string;
}

export const DEFAULT_BRAND: AgencyBrand = {
  name: "",
  accent: "#d7ff64",
  logoUrl: "",
};

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function text(value: unknown, max = 10000): value is string {
  return typeof value === "string" && value.length <= max;
}

function stringList(value: unknown, max = 300): value is string[] {
  return Array.isArray(value) && value.length <= max && value.every((item) => text(item, 4000));
}

function oneOf(value: unknown, options: readonly string[]): value is string {
  return typeof value === "string" && options.includes(value);
}

function webUrl(value: unknown): value is string {
  if (!text(value, 2048)) return false;
  try {
    const parsed = new URL(value);
    return ["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function isAuditResult(value: unknown): value is AuditResult {
  const result = record(value);
  if (!result) return false;
  const execution = record(result.execution);
  const target = record(result.target);
  const coverage = record(result.coverage);
  const limitations = record(result.limitations);
  if (!execution || !target || !coverage || !limitations) return false;

  const executionShape =
    oneOf(execution.kind, ["inferred", "owned-fixture"]) &&
    oneOf(execution.qualifier, ["inferred", "executed"]) &&
    oneOf(execution.mutationPolicy, ["read-only", "fixture-only"]) &&
    oneOf(execution.verifiedBy, ["none", "server-route-allowlist"]) &&
    text(execution.statement, 2000);
  if (!executionShape) return false;
  if (
    execution.qualifier === "executed" &&
    !(
      execution.kind === "owned-fixture" &&
      execution.mutationPolicy === "fixture-only" &&
      execution.verifiedBy === "server-route-allowlist"
    )
  ) return false;
  if (
    execution.qualifier === "inferred" &&
    execution.kind === "inferred" &&
    (execution.mutationPolicy !== "read-only" || execution.verifiedBy !== "none")
  ) return false;

  if (
    !text(result.id, 300) ||
    result.schemaVersion !== "1.0.0" ||
    !text(result.createdAt, 100) ||
    !oneOf(result.status, ["complete", "partial", "blocked", "failed"]) ||
    !text(result.verdict, 4000) ||
    !webUrl(target.submittedUrl) ||
    !webUrl(target.finalUrl) ||
    !text(target.hostname, 255) ||
    !(target.pageTitle === null || text(target.pageTitle, 1000)) ||
    !oneOf(target.platform, ["shopify", "woocommerce", "custom", "unknown"])
  ) return false;

  if (
    typeof coverage.plannedChecks !== "number" ||
    typeof coverage.completedChecks !== "number" ||
    !oneOf(coverage.confidence, ["high", "medium", "insufficient"]) ||
    !Array.isArray(coverage.skippedChecks) ||
    coverage.skippedChecks.length > 300 ||
    !coverage.skippedChecks.every((item) => {
      const check = record(item);
      return !!check && text(check.id, 300) && text(check.reason, 4000);
    }) ||
    !stringList(limitations.statements, 300)
  ) return false;

  if (
    !Array.isArray(result.scores) ||
    result.scores.length > 4 ||
    !result.scores.every((item) => {
      const score = record(item);
      return (
        !!score &&
        oneOf(score.id, ["machine-comprehension", "transaction-readiness"]) &&
        text(score.label, 500) &&
        (score.value === null || typeof score.value === "number") &&
        score.maxValue === 100 &&
        Array.isArray(score.components) &&
        score.components.length <= 100 &&
        score.components.every((componentValue) => {
          const component = record(componentValue);
          return (
            !!component &&
            text(component.id, 300) &&
            text(component.label, 500) &&
            typeof component.points === "number" &&
            typeof component.maxPoints === "number" &&
            oneOf(component.status, ["pass", "warn", "fail", "skipped", "not-tested"]) &&
            text(component.explanation, 5000) &&
            stringList(component.evidenceIds)
          );
        })
      );
    })
  ) return false;

  if (
    !Array.isArray(result.fields) ||
    result.fields.length > 100 ||
    !result.fields.every((item) => {
      const field = record(item);
      return (
        !!field &&
        text(field.key, 300) &&
        text(field.label, 500) &&
        ["string", "number", "boolean"].includes(typeof field.value) ||
        field?.value === null
      ) && (
        !!field &&
        typeof field.present === "boolean" &&
        oneOf(field.confidence, ["high", "medium", "low"]) &&
        oneOf(field.visibility, ["machine-readable", "human-only", "missing", "ambiguous"]) &&
        stringList(field.evidenceIds)
      );
    })
  ) return false;

  if (
    !Array.isArray(result.evidence) ||
    result.evidence.length > 200 ||
    !result.evidence.every((item) => {
      const evidence = record(item);
      return (
        !!evidence &&
        text(evidence.id, 300) &&
        oneOf(evidence.source, ["html", "json-ld", "open-graph", "http-header", "robots", "sitemap", "shopify-json", "fixture-execution"]) &&
        webUrl(evidence.url) &&
        text(evidence.excerpt, 12000) &&
        text(evidence.fetchedAt, 100) &&
        (evidence.httpStatus === undefined || typeof evidence.httpStatus === "number") &&
        (evidence.selector === undefined || text(evidence.selector, 1000)) &&
        (evidence.note === undefined || text(evidence.note, 4000))
      );
    })
  ) return false;

  if (
    !Array.isArray(result.journeys) ||
    result.journeys.length > 6 ||
    !result.journeys.every((item) => {
      const journey = record(item);
      return (
        !!journey &&
        oneOf(journey.id, ["researcher", "gift-buyer", "decisive-mobile"]) &&
        text(journey.label, 500) &&
        text(journey.intent, 4000) &&
        oneOf(journey.status, ["complete", "partial", "blocked"]) &&
        text(journey.verdict, 4000) &&
        stringList(journey.requiredFieldKeys) &&
        stringList(journey.recoveredFieldKeys) &&
        Array.isArray(journey.steps) &&
        journey.steps.length <= 100 &&
        journey.steps.every((stepValue) => {
          const step = record(stepValue);
          return (
            !!step &&
            text(step.id, 300) &&
            text(step.label, 500) &&
            oneOf(step.status, ["pass", "warn", "fail", "skipped", "not-tested"]) &&
            text(step.observation, 5000) &&
            stringList(step.evidenceIds)
          );
        })
      );
    })
  ) return false;

  if (
    !Array.isArray(result.findings) ||
    result.findings.length > 100 ||
    !result.findings.every((item) => {
      const finding = record(item);
      if (!finding) return false;
      const ticket = record(finding.ticket);
      const fix = finding.fix === undefined ? null : record(finding.fix);
      return (
        text(finding.id, 300) &&
        oneOf(finding.category, ["comprehension", "transaction", "reachability", "trust", "semantics"]) &&
        oneOf(finding.classification, ["machine-invisible", "incomplete", "ambiguous", "action-blocking"]) &&
        oneOf(finding.severity, ["critical", "high", "medium", "low", "info"]) &&
        text(finding.title, 1000) &&
        text(finding.summary, 6000) &&
        text(finding.whyItMatters, 6000) &&
        text(finding.recommendation, 6000) &&
        Array.isArray(finding.affectedAgents) &&
        finding.affectedAgents.length <= 3 &&
        finding.affectedAgents.every((agent) => oneOf(agent, ["researcher", "gift-buyer", "decisive-mobile"])) &&
        !!ticket &&
        oneOf(ticket.size, ["XS", "S", "M", "L"]) &&
        text(ticket.hours, 200) &&
        text(ticket.scope, 5000) &&
        stringList(finding.evidenceIds) &&
        (
          finding.fix === undefined ||
          (
            !!fix &&
            oneOf(fix.language, ["json", "html", "text"]) &&
            text(fix.title, 1000) &&
            text(fix.code, 30000) &&
            oneOf(fix.operation, ["add", "change", "review"])
          )
        )
      );
    })
  ) return false;

  if (
    !Array.isArray(result.trace) ||
    result.trace.length > 300 ||
    !result.trace.every((item) => {
      const trace = record(item);
      return (
        !!trace &&
        text(trace.id, 300) &&
        oneOf(trace.phase, ["safety", "retrieval", "extraction", "traversal", "scoring"]) &&
        text(trace.label, 1000) &&
        oneOf(trace.status, ["pass", "warn", "fail", "skipped", "not-tested", "running"]) &&
        text(trace.detail, 6000) &&
        text(trace.observedAt, 100) &&
        (trace.metrics === undefined || !!record(trace.metrics))
      );
    })
  ) return false;

  return true;
}

function available(): boolean {
  return typeof window !== "undefined" && "localStorage" in window;
}

export function getAuditHistory(): StoredAudit[] {
  if (!available()) return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(HISTORY_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is StoredAudit => {
        const saved = record(item);
        return (
          !!saved &&
          text(saved.localId, 100) &&
          text(saved.savedAt, 100) &&
          isAuditResult(saved.result)
        );
      })
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function saveAudit(result: AuditResult): StoredAudit | null {
  if (!available() || !isAuditResult(result)) return null;
  const localId =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const item: StoredAudit = {
    localId,
    savedAt: new Date().toISOString(),
    result,
  };
  try {
    const next = [item, ...getAuditHistory()].slice(0, MAX_ITEMS);
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    return item;
  } catch {
    return null;
  }
}

export function getStoredAudit(localId: string): StoredAudit | null {
  if (!localId || localId.length > 100) return null;
  return getAuditHistory().find((item) => item.localId === localId) || null;
}

export function removeStoredAudit(localId: string): void {
  if (!available()) return;
  try {
    const next = getAuditHistory().filter((item) => item.localId !== localId);
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Device storage can be unavailable; removal remains best-effort.
  }
}

function sanitizeText(value: unknown, max: number): string {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max)
    : "";
}

export function sanitizeBrand(value: Partial<AgencyBrand>): AgencyBrand {
  const name = sanitizeText(value.name, 60);
  const accent =
    typeof value.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(value.accent)
      ? value.accent.toLowerCase()
      : DEFAULT_BRAND.accent;
  let logoUrl = "";
  const rawLogo = sanitizeText(value.logoUrl, 500);
  if (rawLogo) {
    try {
      const parsed = new URL(rawLogo);
      if (parsed.protocol === "https:") logoUrl = parsed.toString();
    } catch {
      logoUrl = "";
    }
  }
  return { name, accent, logoUrl };
}

export function getAgencyBrand(): AgencyBrand {
  if (!available()) return DEFAULT_BRAND;
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(BRAND_KEY) || "{}");
    return parsed && typeof parsed === "object"
      ? sanitizeBrand(parsed as Partial<AgencyBrand>)
      : DEFAULT_BRAND;
  } catch {
    return DEFAULT_BRAND;
  }
}

export function saveAgencyBrand(value: Partial<AgencyBrand>): AgencyBrand {
  const brand = sanitizeBrand(value);
  if (available()) {
    try {
      window.localStorage.setItem(BRAND_KEY, JSON.stringify(brand));
    } catch {
      // Branding remains usable for the current render when storage is blocked.
    }
  }
  return brand;
}
