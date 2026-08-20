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

function isAuditResult(value: unknown): value is AuditResult {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<AuditResult>;
  return (
    candidate.schemaVersion === "1.0.0" &&
    typeof candidate.createdAt === "string" &&
    typeof candidate.verdict === "string" &&
    !!candidate.target &&
    typeof candidate.target.hostname === "string" &&
    Array.isArray(candidate.scores) &&
    Array.isArray(candidate.findings) &&
    Array.isArray(candidate.journeys) &&
    Array.isArray(candidate.evidence) &&
    Array.isArray(candidate.fields) &&
    Array.isArray(candidate.trace) &&
    !!candidate.limitations &&
    Array.isArray(candidate.limitations.statements)
  );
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
        if (!item || typeof item !== "object") return false;
        const record = item as Partial<StoredAudit>;
        return (
          typeof record.localId === "string" &&
          typeof record.savedAt === "string" &&
          isAuditResult(record.result)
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
