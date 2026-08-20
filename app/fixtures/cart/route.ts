import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SKU = "NS-MFP-24-SAGE";
const VARIANT = "alpine-sage";

type Fields = { sku?: unknown; variant?: unknown; quantity?: unknown };

function notAllowed() {
  return NextResponse.json(
    { ok: false, error: "method_not_allowed", allowed: ["POST"] },
    { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } },
  );
}

async function fields(request: Request): Promise<Fields | null> {
  const type = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (type.includes("application/json")) {
    const value: unknown = await request.json();
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Fields : null;
  }
  if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    const form = await request.formData();
    return { sku: form.get("sku"), variant: form.get("variant"), quantity: form.get("quantity") };
  }
  return null;
}

export function GET() { return notAllowed(); }

export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > 2_048) {
    return NextResponse.json({ ok: false, error: "payload_too_large" }, { status: 413, headers: { "Cache-Control": "no-store" } });
  }

  let body: Fields | null = null;
  try { body = await fields(request); } catch { body = null; }
  if (!body) {
    return NextResponse.json({ ok: false, error: "unsupported_or_invalid_payload" }, { status: 415, headers: { "Cache-Control": "no-store" } });
  }

  const quantity = Number(body.quantity ?? 1);
  if (body.sku !== SKU || body.variant !== VARIANT || !Number.isInteger(quantity) || quantity < 1 || quantity > 3) {
    return NextResponse.json(
      { ok: false, error: "fixture_line_rejected", accepted: { sku: SKU, variant: VARIANT, quantity: "1-3" } },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json({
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
  }, { status: 200, headers: { "Cache-Control": "no-store" } });
}
