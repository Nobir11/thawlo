import { NextResponse } from "next/server";
import { clientIp, rateLimit, readJsonCapped } from "@/lib/security";
import { lookupPromo, promoUsable, discounted, PRICES } from "@/lib/promo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Validate a promo code. Brute-force guarded (10 tries / 15 min / IP),
 * generic error for every failure (no code enumeration), and this
 * endpoint can NEVER grant access. Checkout stays on Gumroad with
 * ?offer_code=CODE, where a card is still required even at 100% off.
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

  const promo = await lookupPromo(code);
  // Small constant delay blunts timing probing of valid vs invalid codes.
  await new Promise((r) => setTimeout(r, 250));
  if (!promoUsable(promo, plan)) {
    return NextResponse.json({ valid: false, error: "That code does not work for this plan." }, { status: 200 });
  }
  return NextResponse.json({
    valid: true,
    code: promo.code,
    percentOff: promo.percentOff,
    plan,
    priceBefore: PRICES[plan],
    priceAfter: discounted(plan, promo.percentOff),
    cardRequired: true,
    note: promo.percentOff >= 100
      ? "100% off. Gumroad still asks for a card at checkout, with no charge. Access starts after Gumroad confirms."
      : "Discount is applied at Gumroad checkout. A card is required there. Access starts after Gumroad confirms payment.",
  });
}
