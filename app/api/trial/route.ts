import { NextResponse } from "next/server";
import { grantEntitlement } from "@/lib/entitlement";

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
  let body: { email?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  }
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
