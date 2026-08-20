import type { AuditStreamEvent } from "@/types/audit";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(): Promise<Response> {
  const event: AuditStreamEvent = {
    type: "error",
    error: {
      code: "NOT_IMPLEMENTED",
      message: "The audit engine is being installed.",
      recoverable: true,
    },
  };
  return Response.json(event, { status: 501 });
}
