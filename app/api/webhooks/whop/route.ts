import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { grantEntitlement } from "@/lib/entitlement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Whop webhook stub, env-gated. When WHOP_WEBHOOK_SECRET is set, the
 * HMAC-SHA256 signature header must verify before anything is granted.
 * Confirm the exact header name/format in Whop's dashboard when enabling.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.WHOP_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook not configured." }, { status: 503 });
  if (secret) {
    const given = req.headers.get("x-whop-signature") || "";
    const expected = createHmac("sha256", secret).update(raw).digest("hex");
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return NextResponse.json({ error: "Bad signature." }, { status: 403 });
    }
  }
  let body: { action?: string; data?: { email?: string; id?: string; plan_id?: string } };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const email = (body.data?.email || "").trim().toLowerCase();
  const saleId = body.data?.id || "";
  if (!email || !saleId) return NextResponse.json({ ok: true, granted: false, note: "No email/id in payload." });

  const cancelled = (body.action || "").includes("cancel") || (body.action || "").includes("refund");
  const granted = await grantEntitlement({
    email,
    plan: "founding",
    provider: "whop",
    providerSaleId: saleId,
    status: cancelled ? "cancelled" : "active",
  });
  return NextResponse.json({ ok: true, granted });
}
