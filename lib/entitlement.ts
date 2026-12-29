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
  expiresAt: string | null;
};

/** Quota per plan. Daily + period caps, auto-reset by calendar (UTC). */
export function quotaFor(ent: Entitlement): { daily: number; period: number; periodLabel: string } {
  if (ent.plan === "trial") return { daily: 5, period: 5, periodLabel: "clients in your trial" };
  // 14-day sprint is stored as monthly + expiry + 15 runs (no schema change needed)
  if (ent.plan === "monthly" && ent.expiresAt) return { daily: 5, period: 15, periodLabel: "clients in your sprint" };
  if (ent.plan === "monthly") return { daily: 5, period: 50, periodLabel: "clients this month" };
  return { daily: 10, period: 100, periodLabel: "clients this month" }; // founding
}
export function planLabel(ent: Entitlement | null): string {
  if (!ent) return "Free";
  if (ent.plan === "trial") return "7-day free trial";
  if (ent.plan === "monthly" && ent.expiresAt) return "14-day sprint · $29";
  if (ent.plan === "monthly") return "Monthly · $19/mo";
  return "Founding · $49 once";
}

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
      `&select=plan,runs_per_month,email,expires_at&order=created_at.desc&limit=1`;
    const res = await fetch(url, { headers: headers(), cache: "no-store" });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ plan: "founding" | "monthly" | "trial"; runs_per_month: number; email: string; expires_at: string | null }>;
    if (!rows[0]) return null;
    return { plan: rows[0].plan, runsPerMonth: rows[0].runs_per_month, email: user.email, userId: user.id, expiresAt: rows[0].expires_at };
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
      `?user_id=eq.${userId}&kind=eq.diagnosis&created_at=gte.${start.toISOString()}&select=id`;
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

export async function recordUsage(ent: Entitlement, kind = "diagnosis"): Promise<void> {
  if (!configured()) return;
  try {
    await fetch(`${process.env.SUPABASE_URL}/rest/v1/usage_events`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ user_id: ent.userId, email: ent.email, kind }),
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
  runsOverride?: number;
  expiresDays?: number;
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
        runs_per_month: input.runsOverride ?? (input.plan === "trial" ? 5 : input.plan === "monthly" ? 50 : 100),
        expires_at: input.expiresDays ? new Date(Date.now() + input.expiresDays * 864e5).toISOString() : input.plan === "trial" ? new Date(Date.now() + 7 * 864e5).toISOString() : null,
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


async function countUsage(userId: string, sinceIso: string, kind = "diagnosis"): Promise<number | null> {
  if (!configured()) return null;
  try {
    const url = `${process.env.SUPABASE_URL}/rest/v1/usage_events?user_id=eq.${userId}&kind=eq.${kind}&created_at=gte.${sinceIso}&select=id`;
    const res = await fetch(url, { headers: { ...headers(), Prefer: "count=exact", Range: "0-0" }, cache: "no-store" });
    const total = Number((res.headers.get("content-range") || "").split("/")[1]);
    return Number.isFinite(total) ? total : null;
  } catch { return null; }
}

export async function usageCounts(userId: string): Promise<{ today: number; month: number; total: number }> {
  const now = new Date();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [today, month, total] = await Promise.all([
    countUsage(userId, dayStart.toISOString()),
    countUsage(userId, monthStart.toISOString()),
    countUsage(userId, "1970-01-01T00:00:00.000Z"),
  ]);
  return { today: today ?? 0, month: month ?? 0, total: total ?? 0 };
}

export function nextUtcMidnight(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
}
export function nextMonthStart(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
}

/** Save a diagnosis to the user's revival history (diagnosis only, no raw thread). */
export async function saveRevival(userId: string, diagnosis: unknown, score: number, verdict: string): Promise<string | null> {
  if (!configured()) return null;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/revivals`, {
      method: "POST",
      headers: { ...headers(), Prefer: "return=representation" },
      body: JSON.stringify({ user_id: userId, diagnosis, score, verdict, status: "draft" }),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ id: string }>;
    return rows[0]?.id ?? null;
  } catch { return null; }
}

export async function listRevivals(userId: string): Promise<unknown[]> {
  if (!configured()) return [];
  try {
    const url = `${process.env.SUPABASE_URL}/rest/v1/revivals?user_id=eq.${userId}&select=id,score,verdict,status,diagnosis,created_at&order=created_at.desc&limit=50`;
    const res = await fetch(url, { headers: headers(), cache: "no-store" });
    return res.ok ? ((await res.json()) as unknown[]) : [];
  } catch { return []; }
}

export async function updateRevivalStatus(userId: string, id: string, status: string): Promise<boolean> {
  if (!configured()) return false;
  try {
    const url = `${process.env.SUPABASE_URL}/rest/v1/revivals?id=eq.${encodeURIComponent(id)}&user_id=eq.${userId}`;
    const res = await fetch(url, { method: "PATCH", headers: headers(), body: JSON.stringify({ status }), cache: "no-store" });
    return res.ok;
  } catch { return false; }
}

export async function getVoiceProfile(userId: string): Promise<Record<string, string>> {
  if (!configured()) return {};
  try {
    const url = `${process.env.SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=voice_profile,display_name`;
    const res = await fetch(url, { headers: headers(), cache: "no-store" });
    if (!res.ok) return {};
    const rows = (await res.json()) as Array<{ voice_profile: Record<string, string> | null; display_name: string | null }>;
    return { ...(rows[0]?.voice_profile ?? {}), displayName: rows[0]?.display_name ?? "" };
  } catch { return {}; }
}

export async function saveVoiceProfile(userId: string, email: string, profile: Record<string, string>): Promise<boolean> {
  if (!configured()) return false;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/profiles?on_conflict=id`, {
      method: "POST",
      headers: { ...headers(), Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ id: userId, email, display_name: profile.displayName || null, voice_profile: profile }),
      cache: "no-store",
    });
    return res.ok;
  } catch { return false; }
}
