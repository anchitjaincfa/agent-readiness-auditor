import { describe, expect, it } from "vitest";
import { AUDIT_SCHEMA_VERSION } from "@/types/audit";

describe("scaffold contract", () => {
  it("pins the public schema version", () => {
    expect(AUDIT_SCHEMA_VERSION).toBe("1.0.0");
  });
});
