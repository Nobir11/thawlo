import { NextResponse } from "next/server";
import { grantEntitlement } from "@/lib/entitlement";
import { clientIp, rateLimit, readJsonCapped, cleanEmail } from "@/lib/security";
import { TERMS_VERSION } from "@/lib/terms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 7-day free trial: 5 full revivals, no card upfront.
 * Flow: email -> trial entitlement row -> Supabase magic link sign-in
 * (sent by Supabase Auth) -> first revival in under a minute.
 * Env-gated: without Supabase configured this returns an honest 501
 * instead of pretending a trial started. One trial per email
 * (provider_sale_id = trial:<email> upserts the same row).
 */
export async function POST(req: Request) {
  const ip = clientIp(req);
  if (!rateLimit(`trial-ip:${ip}`, 5, 3600_000)) {
    return NextResponse.json({ error: "Too many tries. Wait a bit and try again." }, { status: 429 });
  }
  const body = await readJsonCapped(req, 1024);
  if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  if (body.termsAccepted !== true || body.termsVersion !== TERMS_VERSION) {
    return NextResponse.json({ error: "Please accept the Terms to start your trial." }, { status: 400 });
  }
  const email = cleanEmail(body.email);
  if (!email) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  if (!rateLimit(`trial-email:${email}`, 3, 86400_000)) {
    return NextResponse.json({ error: "Too many tries for this email today." }, { status: 429 });
  }
  const disposable = ["mailinator.com","tempmail.com","10minutemail.com","guerrillamail.com","yopmail.com","throwaway.email","sharklasers.com"];
  if (disposable.includes(email.split("@")[1])) {
    return NextResponse.json({ error: "Use a real email so your sign-in link can reach you." }, { status: 400 });
  }
  // One trial per email, ever: an existing trial row is never extended
  // or reset by re-submitting (that was a free-trial-forever hole).
  let alreadyTrial = false;
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      const res = await fetch(
        `${process.env.SUPABASE_URL}/rest/v1/entitlements?provider=eq.trial&provider_sale_id=eq.${encodeURIComponent("trial:" + email)}&select=id&limit=1`,
        { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store" });
      if (res.ok) alreadyTrial = ((await res.json()) as unknown[]).length > 0;
    } catch { /* fall through; upsert below is still one row per email */ }
  }
  if (alreadyTrial) {
    return NextResponse.json({
      ok: true, trial: { days: 7, revivals: 5, cardRequired: false },
      next: "This email already had its trial. Sign in to see your plan, or pick monthly or founding.",
    });
  }
  // Acceptance proof: timestamped usage event with the Terms version.
  try {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (key) await fetch(`${process.env.SUPABASE_URL}/rest/v1/usage_events`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email, kind: `terms_accepted:${TERMS_VERSION}` }),
      cache: "no-store",
    });
  } catch {}
  const granted = await grantEntitlement({
    email,
    plan: "trial",
    provider: "trial",
    providerSaleId: `trial:${email}`,
  });
  if (!granted) {
    return NextResponse.json(
      { error: "Trial sign-up is not connected yet. Run the free diagnosis, or email nobir.contact@gmail.com." },
      { status: 501 },
    );
  }
  // Send the magic sign-in link via Supabase Auth.
  try {
    await fetch(`${process.env.SUPABASE_URL}/auth/v1/otp`, {
      method: "POST",
      headers: {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY as string,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, create_user: true }),
      cache: "no-store",
    });
  } catch { /* entitlement exists; user can request link again */ }
  return NextResponse.json({
    ok: true,
    trial: { days: 7, revivals: 5, cardRequired: false },
    next: "Check your email for the sign-in link. Then paste your first silent chat.",
  });
}
