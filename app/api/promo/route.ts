import { NextResponse } from "next/server";
import { clientIp, rateLimit, readJsonCapped } from "@/lib/security";
import { lookupPromo, promoUsable, discounted, PRICES, logPromoAttempt } from "@/lib/promo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Validate a promo code. Brute-force guarded (10 tries / 15 min / IP),
 * generic error for every failure (no code enumeration), and this
 * endpoint can NEVER grant access. Checkout stays on Gumroad with
 * ?offer_code=CODE. Card truth: $0 total (100%) = no card field on
 * Gumroad; 99% max keeps a charge so a card is required.
 * Every attempt + checkout click is logged for the admin dashboard.
 */
export async function POST(req: Request) {
  const ip = clientIp(req);
  if (!rateLimit(`promo:${ip}`, 10, 15 * 60_000)) {
    return NextResponse.json({ error: "Too many tries. Wait a few minutes." }, { status: 429 });
  }
  const body = await readJsonCapped(req, 1024);
  if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const code = typeof body.code === "string" ? body.code : "";
  const plan = body.plan === "monthly" || body.plan === "founding" ? body.plan : null;
  if (!plan) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  if (body.action === "click") {
    // Checkout-click tracking only; still validates, never grants.
    const p = await lookupPromo(code);
    const ok = promoUsable(p, plan);
    await logPromoAttempt(code, plan, "checkout_click", ok, ip);
    return NextResponse.json({ ok });
  }
  const promo = await lookupPromo(code);
  // Small constant delay blunts timing probing of valid vs invalid codes.
  await new Promise((r) => setTimeout(r, 250));
  if (!promoUsable(promo, plan)) {
    await logPromoAttempt(code, plan, "validate", false, ip);
    return NextResponse.json({ valid: false, error: "That code does not work for this plan." }, { status: 200 });
  }
  await logPromoAttempt(promo.code, plan, "validate", true, ip);
  return NextResponse.json({
    valid: true,
    code: promo.code,
    percentOff: promo.percentOff,
    plan,
    priceBefore: PRICES[plan],
    priceAfter: discounted(plan, promo.percentOff),
    cardRequired: promo.percentOff < 100,
    note: promo.percentOff >= 100
      ? "100% off, $0 total. Gumroad does not ask for a card at $0. Access starts after Gumroad confirms."
      : "Discount is applied at Gumroad checkout. A card is required there. Access starts after Gumroad confirms payment.",
  });
}
