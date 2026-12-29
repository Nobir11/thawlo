/**
 * Entitlement checks, env-gated.
 *
 * When SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are unset, every function
 * is a no-op and the free demo behaves exactly as before (zero-env works).
 * When configured, a signed-in user's Supabase JWT (Authorization: Bearer)
 * is verified against Supabase Auth, then their active entitlement and
 * monthly usage are checked server-side. The service-role key is used
 * only here, on the server, and is never sent to the browser.
 */

export type Entitlement = {
  plan: "founding" | "monthly" | "trial";
  runsPerMonth: number;
  email: string;
  userId: string;
};

function configured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function headers(): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

export async function verifyUser(req: Request): Promise<{ id: string; email: string } | null> {
  if (!configured()) return null;
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return null;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY as string, Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string; email?: string };
    if (!user.id || !user.email) return null;
    return { id: user.id, email: user.email };
  } catch {
    return null;
  }
}

export async function getEntitlement(req: Request): Promise<Entitlement | null> {
  const user = await verifyUser(req);
  if (!user) return null;
  try {
    const url =
      `${process.env.SUPABASE_URL}/rest/v1/entitlements` +
      `?status=eq.active&or=(expires_at.is.null,expires_at.gt.${new Date().toISOString()})&or=(user_id.eq.${user.id},email.ilike.${encodeURIComponent(user.email)})` +
      `&select=plan,runs_per_month,email&order=created_at.desc&limit=1`;
    const res = await fetch(url, { headers: headers(), cache: "no-store" });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ plan: "founding" | "monthly" | "trial"; runs_per_month: number; email: string }>;
    if (!rows[0]) return null;
    return { plan: rows[0].plan, runsPerMonth: rows[0].runs_per_month, email: user.email, userId: user.id };
  } catch {
    return null;
  }
}

/** Count this calendar month's paid runs. Returns null when not configured. */
export async function monthlyUsage(userId: string): Promise<number | null> {
  if (!configured()) return null;
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  try {
    const url =
      `${process.env.SUPABASE_URL}/rest/v1/usage_events` +
      `?user_id=eq.${userId}&created_at=gte.${start.toISOString()}&select=id`;
    const res = await fetch(url, {
      headers: { ...headers(), Prefer: "count=exact", Range: "0-0" },
      cache: "no-store",
    });
    const range = res.headers.get("content-range") || "";
    const total = Number(range.split("/")[1]);
    return Number.isFinite(total) ? total : null;
  } catch {
    return null;
  }
}

export async function recordUsage(ent: Entitlement): Promise<void> {
  if (!configured()) return;
  try {
    await fetch(`${process.env.SUPABASE_URL}/rest/v1/usage_events`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ user_id: ent.userId, email: ent.email, kind: "diagnosis" }),
      cache: "no-store",
    });
  } catch { /* usage logging must never break a diagnosis */ }
}

/** Upsert an entitlement from a verified payment webhook. */
export async function grantEntitlement(input: {
  email: string;
  plan: "founding" | "monthly" | "trial";
  provider: "gumroad" | "whop" | "paddle" | "manual" | "trial";
  providerSaleId: string;
  status?: "active" | "refunded" | "cancelled";
}): Promise<boolean> {
  if (!configured()) return false;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/entitlements?on_conflict=provider,provider_sale_id`, {
      method: "POST",
      headers: { ...headers(), Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({
        email: input.email.toLowerCase(),
        plan: input.plan,
        provider: input.provider,
        provider_sale_id: input.providerSaleId,
        status: input.status || "active",
        runs_per_month: input.plan === "trial" ? 5 : 25,
        expires_at: input.plan === "trial" ? new Date(Date.now() + 7 * 864e5).toISOString() : null,
        updated_at: new Date().toISOString(),
      }),
      cache: "no-store",
    });
    if (!res.ok) console.error("grantEntitlement failed", res.status, (await res.text()).slice(0,300));
    return res.ok;
  } catch (e) {
    console.error("grantEntitlement error", e);
    return false;
  }
}
