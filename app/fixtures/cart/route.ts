import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SKU = "NS-MFP-24-SAGE";
const VARIANT = "alpine-sage";
const MAX_BODY_BYTES = 2_048;

type Fields = { sku?: unknown; variant?: unknown; quantity?: unknown };

class PayloadTooLargeError extends Error {}

function json(body: unknown, status: number, extraHeaders: HeadersInit = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...extraHeaders },
  });
}

async function readBoundedBody(request: Request): Promise<string> {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const bytes = Number(declared);
    if (!Number.isSafeInteger(bytes) || bytes < 0) throw new TypeError("Invalid content length");
    if (bytes > MAX_BODY_BYTES) throw new PayloadTooLargeError();
  }

  if (!request.body) return "";

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel("Fixture cart payload limit exceeded");
      throw new PayloadTooLargeError();
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(merged);
}

function parseFields(contentType: string, text: string): Fields | null {
  if (contentType.includes("application/json")) {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Fields : null;
  }
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = new URLSearchParams(text);
    return { sku: form.get("sku"), variant: form.get("variant"), quantity: form.get("quantity") };
  }
  return null;
}

export function GET() {
  return json({ ok: false, error: "method_not_allowed", allowed: ["POST"] }, 405, { Allow: "POST" });
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json") && !contentType.includes("application/x-www-form-urlencoded")) {
    return json({ ok: false, error: "unsupported_media_type" }, 415);
  }

  let body: Fields | null;
  try {
    body = parseFields(contentType, await readBoundedBody(request));
  } catch (error) {
    if (error instanceof PayloadTooLargeError) return json({ ok: false, error: "payload_too_large" }, 413);
    return json({ ok: false, error: "invalid_payload" }, 400);
  }
  if (!body) return json({ ok: false, error: "invalid_payload" }, 400);

  const quantity = Number(body.quantity ?? 1);
  if (body.sku !== SKU || body.variant !== VARIANT || !Number.isInteger(quantity) || quantity < 1 || quantity > 3) {
    return json({
      ok: false,
      error: "fixture_line_rejected",
      accepted: { sku: SKU, variant: VARIANT, quantity: "1-3" },
    }, 400);
  }

  return json({
    ok: true,
    execution: "owned-fixture-simulation",
    persisted: false,
    payment: false,
    cart: {
      id: "northstar-demo-cart",
      currency: "USD",
      itemCount: quantity,
      subtotal: (148 * quantity).toFixed(2),
      lines: [{ id: "northstar-meridian-sage", sku: SKU, variant: VARIANT, name: "Meridian Field Pack", unitPrice: "148.00", quantity }],
    },
  }, 200);
}
