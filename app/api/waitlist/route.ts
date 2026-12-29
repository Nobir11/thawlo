import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Waitlist capture. Forwards to WAITLIST_WEBHOOK_URL when configured
 * (form backend / CRM / Supabase edge function). When unset, returns an
 * honest not-connected state instead of pretending the email was stored.
 */
export async function POST(req: Request) {
  if (!rateLimit(`waitlist:${clientIp(req)}`, 5, 3600_000)) return NextResponse.json({ error: "Too many tries. Wait a bit." }, { status: 429 });
  let email = "";
  try {
    const body = (await req.json()) as { email?: unknown };
    email = typeof body.email === "string" ? body.email.trim() : "";
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  }

  const webhook = process.env.WAITLIST_WEBHOOK_URL;
  if (!webhook) {
    return NextResponse.json(
      {
        stored: false,
        error: "Waitlist capture is not connected yet. Email nobir.contact@gmail.com and you will be added by hand.",
      },
      { status: 501 },
    );
  }

  try {
    const res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, source: "thawlo-waitlist", at: new Date().toISOString() }),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(String(res.status));
    return NextResponse.json({ stored: true });
  } catch {
    return NextResponse.json(
      { stored: false, error: "Could not save that just now. Try again in a minute." },
      { status: 502 },
    );
  }
}
