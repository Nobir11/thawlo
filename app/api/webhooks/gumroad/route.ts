import { NextResponse } from "next/server";
import { grantEntitlement, recordBillingEvent } from "@/lib/entitlement";
import { claimPromoUse, lookupPromo, recordPromoAmount } from "@/lib/promo";
import { clientIp, rateLimit, cleanEmail } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Gumroad Ping webhook. Gumroad does not sign pings, so NEVER trust the
 * payload: access is granted only after the sale license key verifies
 * against Gumroad for the exact product, and the license purchase email
 * matches the ping email. Fail-closed when unconfigured.
 * Replay-safe: entitlement upserts on (provider, provider_sale_id) and
 * promo claim is unique per sale_id. Refund/dispute revokes access.
 * A promo code alone never reaches this route and never grants access.
 */
export async function POST(req: Request) {
  if (!rateLimit(`gumroad-wh:${clientIp(req)}`, 60, 60_000)) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  let form: FormData;
  try { form = await req.formData(); }
  catch { return NextResponse.json({ error: "Invalid payload." }, { status: 400 }); }

  const email = cleanEmail(String(form.get("email") || ""));
  const saleId = String(form.get("sale_id") || "").slice(0, 200);
  const licenseKey = String(form.get("license_key") || "").slice(0, 200);
  const permalink = String(form.get("product_permalink") || "").slice(0, 200).toLowerCase();
  const refunded = String(form.get("refunded") || "") === "true"
    || String(form.get("disputed") || "") === "true"
    || String(form.get("chargebacked") || "") === "true";
  const offerCode = String(form.get("offer_code") || form.get("discount_code") || "").slice(0, 32);

  if (!email || !saleId || !permalink) {
    return NextResponse.json({ error: "Missing sale fields." }, { status: 400 });
  }
  // Exact product allowlist: anything else is not ours, never grants.
  const foundingId = process.env.GUMROAD_PRODUCT_ID || "thawlo-founding";
  const monthlyId = process.env.GUMROAD_MONTHLY_PRODUCT_ID || "thawlo-monthly";
  const isFounding = permalink === foundingId || permalink === "thawlo-founding";
  const isMonthly = permalink === monthlyId || permalink === "thawlo-monthly";
  if (!isFounding && !isMonthly) {
    return NextResponse.json({ error: "Unknown product." }, { status: 403 });
  }
  if (!licenseKey) return NextResponse.json({ error: "Missing license key." }, { status: 400 });

  const productId = isMonthly ? monthlyId : foundingId;
  let purchase: { email?: string; refunded?: boolean; disputed?: boolean; chargebacked?: boolean; subscription_cancelled_at?: string | null; subscription_ended_at?: string | null } = {};
  try {
    const res = await fetch("https://api.gumroad.com/v2/licenses/verify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ product_id: productId, license_key: licenseKey, increment_uses_count: "false" }),
      cache: "no-store",
    });
    const data = (await res.json()) as { success?: boolean; purchase?: typeof purchase };
    if (!data.success) return NextResponse.json({ error: "License verification failed." }, { status: 403 });
    purchase = data.purchase || {};
  } catch {
    return NextResponse.json({ error: "Verification unavailable." }, { status: 502 });
  }
  // License must belong to the buyer in the ping (stops license replay
  // with a different email to steal access).
  if (purchase.email && cleanEmail(purchase.email) !== email) {
    return NextResponse.json({ error: "License email mismatch." }, { status: 403 });
  }
  const revoked = refunded || purchase.refunded === true || purchase.disputed === true
    || purchase.chargebacked === true || Boolean(purchase.subscription_ended_at);
  const plan = isMonthly ? "monthly" : "founding";
  const priceCentsRaw = Number(form.get("price"));
  const amountCents = Number.isFinite(priceCentsRaw) && priceCentsRaw >= 0 ? Math.round(priceCentsRaw) : null;
  const cancelledAt = purchase.subscription_cancelled_at || null;
  const granted = await grantEntitlement({
    email, plan, provider: "gumroad", providerSaleId: saleId,
    status: revoked ? "refunded" : "active",
    amountCents, currency: String(form.get("currency") || "USD").slice(0, 8).toUpperCase(),
    offerCode: offerCode || null, productPermalink: permalink,
    cancelledAt, refundedAt: revoked ? new Date().toISOString() : null,
    ...(isMonthly ? { expiresDays: 35 } : {}),
  });
  if (granted) {
    const event = revoked ? (String(form.get("disputed") || "") === "true" || purchase.disputed ? "disputed" : "refunded")
      : cancelledAt ? "cancelled" : "payment";
    await recordBillingEvent({ email, saleId, event, amountCents,
      detail: `${plan} via Gumroad${offerCode ? ` · offer ${offerCode}` : ""}${cancelledAt && !revoked ? " · stays active until period end" : ""}` });
  }
  if (!granted) return NextResponse.json({ error: "Could not save entitlement." }, { status: 502 });
  // Track promo use only after a verified, non-refunded sale.
  let promoClaimed = false;
  if (!revoked && offerCode) {
    promoClaimed = await claimPromoUse(offerCode, saleId, email, plan);
    if (promoClaimed) {
      const priceCents = amountCents;
      const promo = await lookupPromo(offerCode);
      await recordPromoAmount(saleId, priceCents, promo?.percentOff ?? null);
    }
  }
  return NextResponse.json({ ok: true, granted, promoClaimed });
}
