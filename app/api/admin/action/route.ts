import { NextResponse } from "next/server";
import { requireOwner, sbHeaders, supabaseConfigured } from "@/lib/admin";
import { grantEntitlement } from "@/lib/entitlement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function POST(req: Request) {
  const owner = await requireOwner(req);
  if (!owner) return NextResponse.json({ error: "Owner only." }, { status: 403 });
  if (!supabaseConfigured()) return NextResponse.json({ error: "Database not connected." }, { status: 501 });

  let body: { action?: string; email?: string; announcement?: string; foundingSpots?: string; maintenance?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }
  const action = String(body.action || "");
  const email = String(body.email || "").trim().toLowerCase().slice(0, 200);

  if (action === "save-settings") {
    const rows = [
      { key: "announcement", value: String(body.announcement || "").slice(0, 300) },
      { key: "founding_spots", value: String(body.foundingSpots || "").replace(/[^0-9]/g, "").slice(0, 3) },
      { key: "maintenance", value: String(body.maintenance || "").slice(0, 300) },
    ];
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/site_settings?on_conflict=key`, {
      method: "POST",
      headers: { ...sbHeaders(), Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(rows), cache: "no-store",
    });
    if (!res.ok) return NextResponse.json({ error: "Settings table not ready. Run the admin SQL first." }, { status: 501 });
    return NextResponse.json({ ok: true });
  }

  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });

  if (action === "grant-trial" || action === "grant-founding" || action === "grant-sprint" || action === "grant-monthly") {
    const plan = action === "grant-trial" ? "trial" : action === "grant-founding" ? "founding" : "monthly";
    const ok = await grantEntitlement({
      email, plan, provider: "manual",
      providerSaleId: `manual:${action}:${email}:${Date.now()}`,
      runsOverride: action === "grant-sprint" ? 15 : undefined,
      expiresDays: action === "grant-sprint" ? 14 : action === "grant-trial" ? 7 : undefined,
    });
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Could not save. Try again." }, { status: 500 });
  }

  if (action === "extend-trial") {
    // Find latest trial entitlement, push expiry +7 days from max(now, expiry)
    const res = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/entitlements?email=ilike.${encodeURIComponent(email)}&plan=eq.trial&order=created_at.desc&limit=1&select=id,expires_at`,
      { headers: sbHeaders(), cache: "no-store" });
    const rows = res.ok ? ((await res.json()) as Array<{ id: string; expires_at: string | null }>) : [];
    if (!rows[0]) return NextResponse.json({ error: "No trial found for this email." }, { status: 404 });
    const base = Math.max(Date.now(), rows[0].expires_at ? new Date(rows[0].expires_at).getTime() : 0);
    const patch = await fetch(`${process.env.SUPABASE_URL}/rest/v1/entitlements?id=eq.${rows[0].id}`, {
      method: "PATCH", headers: sbHeaders(),
      body: JSON.stringify({ expires_at: new Date(base + 7 * 864e5).toISOString(), status: "active", updated_at: new Date().toISOString() }),
      cache: "no-store",
    });
    return patch.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Could not extend." }, { status: 500 });
  }

  if (action === "cancel") {
    const res = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/entitlements?email=ilike.${encodeURIComponent(email)}&status=eq.active`,
      { method: "PATCH", headers: sbHeaders(),
        body: JSON.stringify({ status: "cancelled", updated_at: new Date().toISOString() }), cache: "no-store" });
    return res.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Could not cancel." }, { status: 500 });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
