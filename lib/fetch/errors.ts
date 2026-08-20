import type { AuditError } from "@/types/audit";

export type FetchErrorCode = Extract<
  AuditError["code"],
  "INVALID_URL" | "PRIVATE_NETWORK" | "FETCH_BLOCKED" | "TIMEOUT" | "TOO_LARGE" | "UNSUPPORTED_CONTENT"
>;

export class SafeFetchError extends Error {
  readonly code: FetchErrorCode;
  readonly recoverable: boolean;

  constructor(code: FetchErrorCode, message: string, recoverable = true) {
    super(message);
    this.name = "SafeFetchError";
    this.code = code;
    this.recoverable = recoverable;
  }
}
