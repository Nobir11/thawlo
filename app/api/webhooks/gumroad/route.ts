import { NextResponse } from "next/server";
import { grantEntitlement } from "@/lib/entitlement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Gumroad Ping webhook. Gumroad does not sign pings, so never trust the
 * payload alone: when GUMROAD_PRODUCT_ID is set we verify the sale's
 * license key against Gumroad's API before granting entitlement.
 * Env-gated: without Supabase configured, grants are acknowledged only.
 */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }
  const email = String(form.get("email") || "").trim().toLowerCase();
  const saleId = String(form.get("sale_id") || "");
  const licenseKey = String(form.get("license_key") || "");
  const refunded = String(form.get("refunded") || "") === "true";
  const productId = process.env.GUMROAD_PRODUCT_ID;

  if (!email || !saleId) {
    return NextResponse.json({ error: "Missing email or sale_id." }, { status: 400 });
  }

  if (!productId) return NextResponse.json({ error: "Webhook not configured." }, { status: 503 });
  if (productId) {
    if (!licenseKey) return NextResponse.json({ error: "Missing license key." }, { status: 400 });
    try {
      const res = await fetch("https://api.gumroad.com/v2/licenses/verify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ product_id: productId, license_key: licenseKey }),
        cache: "no-store",
      });
      const data = (await res.json()) as { success?: boolean };
      if (!data.success) return NextResponse.json({ error: "License verification failed." }, { status: 403 });
    } catch {
      return NextResponse.json({ error: "Verification unavailable." }, { status: 502 });
    }
  }

  const permalink = String(form.get("product_permalink") || "");
  const isSprint = permalink.includes("sprint");
  const plan = isSprint || permalink.includes("monthly") ? "monthly" : "founding";
  const granted = await grantEntitlement({
    email,
    plan,
    provider: "gumroad",
    providerSaleId: saleId,
    status: refunded ? "refunded" : "active",
    ...(isSprint ? { runsOverride: 15, expiresDays: 14 } : {}),
  });
  return NextResponse.json({ ok: true, granted });
}
