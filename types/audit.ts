export const AUDIT_SCHEMA_VERSION = "1.0.0" as const;

export type AuditStatus = "complete" | "partial" | "blocked" | "failed";
export type CheckStatus = "pass" | "warn" | "fail" | "skipped" | "not-tested";
export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type FindingClassification =
  | "machine-invisible"
  | "incomplete"
  | "ambiguous"
  | "action-blocking";
export type AgentId = "researcher" | "gift-buyer" | "decisive-mobile";
export type ProvenanceSource =
  | "html"
  | "json-ld"
  | "open-graph"
  | "http-header"
  | "robots"
  | "sitemap"
  | "shopify-json"
  | "fixture-execution";

export interface AuditRequest {
  url: string;
  demo?: "good" | "broken";
}

export interface AuditExecution {
  kind: "inferred" | "owned-fixture";
  qualifier: "inferred" | "executed";
  mutationPolicy: "read-only" | "fixture-only";
  verifiedBy: "none" | "server-route-allowlist";
  statement: string;
}

export interface AuditError {
  code:
    | "INVALID_URL"
    | "PRIVATE_NETWORK"
    | "FETCH_BLOCKED"
    | "TIMEOUT"
    | "TOO_LARGE"
    | "RATE_LIMITED"
    | "UNSUPPORTED_CONTENT"
    | "INTERNAL"
    | "NOT_IMPLEMENTED";
  message: string;
  recoverable: boolean;
}

export interface TraceEvent {
  id: string;
  phase: "safety" | "retrieval" | "extraction" | "traversal" | "scoring";
  label: string;
  status: CheckStatus | "running";
  detail: string;
  observedAt: string;
  metrics?: Record<string, string | number | boolean>;
}

export interface Evidence {
  id: string;
  source: ProvenanceSource;
  url: string;
  excerpt: string;
  fetchedAt: string;
  httpStatus?: number;
  selector?: string;
  note?: string;
}

export interface ExtractedField<T = string | number | boolean | null> {
  key: string;
  label: string;
  value: T;
  present: boolean;
  confidence: "high" | "medium" | "low";
  visibility: "machine-readable" | "human-only" | "missing" | "ambiguous";
  evidenceIds: string[];
}

export interface ScoreComponent {
  id: string;
  label: string;
  points: number;
  maxPoints: number;
  status: CheckStatus;
  explanation: string;
  evidenceIds: string[];
}

export interface AuditScore {
  id: "machine-comprehension" | "transaction-readiness";
  label: string;
  value: number | null;
  maxValue: 100;
  components: ScoreComponent[];
}

export interface JourneyStep {
  id: string;
  label: string;
  status: CheckStatus;
  observation: string;
  evidenceIds: string[];
}

export interface AgentJourney {
  id: AgentId;
  label: string;
  intent: string;
  status: "complete" | "partial" | "blocked";
  verdict: string;
  requiredFieldKeys: string[];
  recoveredFieldKeys: string[];
  steps: JourneyStep[];
}

export interface TicketEstimate {
  size: "XS" | "S" | "M" | "L";
  hours: string;
  scope: string;
}

export interface CodeFix {
  language: "json" | "html" | "text";
  title: string;
  code: string;
  operation: "add" | "change" | "review";
}

export interface Finding {
  id: string;
  category: "comprehension" | "transaction" | "reachability" | "trust" | "semantics";
  classification: FindingClassification;
  severity: Severity;
  title: string;
  summary: string;
  whyItMatters: string;
  recommendation: string;
  affectedAgents: AgentId[];
  ticket: TicketEstimate;
  evidenceIds: string[];
  fix?: CodeFix;
}

export interface AuditCoverage {
  plannedChecks: number;
  completedChecks: number;
  skippedChecks: Array<{ id: string; reason: string }>;
  confidence: "high" | "medium" | "insufficient";
}

export interface AuditTarget {
  submittedUrl: string;
  finalUrl: string;
  hostname: string;
  pageTitle: string | null;
  platform: "shopify" | "woocommerce" | "custom" | "unknown";
}

export interface AuditLimitations {
  statements: string[];
}

export interface AuditResult {
  schemaVersion: typeof AUDIT_SCHEMA_VERSION;
  id: string;
  createdAt: string;
  status: AuditStatus;
  execution: AuditExecution;
  verdict: string;
  target: AuditTarget;
  coverage: AuditCoverage;
  scores: AuditScore[];
  fields: ExtractedField[];
  journeys: AgentJourney[];
  findings: Finding[];
  evidence: Evidence[];
  trace: TraceEvent[];
  limitations: AuditLimitations;
}

export type AuditStreamEvent =
  | { type: "trace"; trace: TraceEvent }
  | { type: "result"; result: AuditResult }
  | { type: "error"; error: AuditError };
