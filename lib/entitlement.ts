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

import { invoiceNumber } from "./invoice";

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
  if (ent.plan === "monthly") return { daily: 5, period: ent.runsPerMonth || 50, periodLabel: "clients this month" };
  if (ent.runsPerMonth >= 100000) return { daily: ent.runsPerMonth, period: ent.runsPerMonth, periodLabel: "clients this month" }; // owner unlimited
  return { daily: 10, period: 100, periodLabel: "clients this month" }; // founding
}
export function planLabel(ent: Entitlement | null): string {
  if (!ent) return "Free";
  if (ent.plan === "trial") return "7-day free trial";
  if (ent.plan === "monthly") return "Monthly · $9.99/mo";
  if (ent.runsPerMonth >= 100000) return "Owner · Lifetime unlimited";
  return "Founding · $49 once";
}

function configured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function headers(): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

// Short in-memory cache: the dashboard fires several API calls at once and
// each used to re-verify the same token with Supabase. 30s max, never past
// the token's own expiry. Keyed by a hash, raw token is not stored.
const verifyCache = new Map<string, { user: { id: string; email: string }; until: number }>();
function tokenKey(token: string): string {
  let h = 5381; for (let i = 0; i < token.length; i++) h = ((h << 5) + h + token.charCodeAt(i)) >>> 0;
  return token.length + ":" + h.toString(36);
}
export async function verifyUser(req: Request): Promise<{ id: string; email: string } | null> {
  if (!configured()) return null;
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return null;
  const key = tokenKey(token);
  const hit = verifyCache.get(key);
  if (hit && hit.until > Date.now()) return hit.user;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY as string, Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string; email?: string };
    if (!user.id || !user.email) return null;
    const verified = { id: user.id, email: user.email };
    let until = Date.now() + 30000;
    try { const exp = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).exp; if (exp) until = Math.min(until, exp * 1000); } catch {}
    if (verifyCache.size > 500) verifyCache.clear();
    verifyCache.set(key, { user: verified, until });
    return verified;
  } catch {
    return null;
  }
}

export async function getEntitlement(req: Request, knownUser?: { id: string; email: string } | null): Promise<Entitlement | null> {
  const user = knownUser !== undefined ? knownUser : await verifyUser(req);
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
  amountCents?: number | null;
  currency?: string;
  offerCode?: string | null;
  productPermalink?: string | null;
  cancelledAt?: string | null;
  refundedAt?: string | null;
}): Promise<boolean> {
  if (!configured()) return false;
  const base: Record<string, unknown> = {
    email: input.email.toLowerCase(),
    plan: input.plan,
    provider: input.provider,
    provider_sale_id: input.providerSaleId,
    status: input.status || "active",
    runs_per_month: input.runsOverride ?? (input.plan === "trial" ? 5 : input.plan === "monthly" ? 50 : 100),
    expires_at: input.expiresDays ? new Date(Date.now() + input.expiresDays * 864e5).toISOString() : input.plan === "trial" ? new Date(Date.now() + 7 * 864e5).toISOString() : null,
    updated_at: new Date().toISOString(),
  };
  const extra: Record<string, unknown> = {};
  if (input.amountCents != null) extra.amount_cents = input.amountCents;
  if (input.currency) extra.currency = input.currency;
  if (input.offerCode) extra.offer_code = input.offerCode;
  if (input.productPermalink) extra.product_permalink = input.productPermalink;
  if (input.cancelledAt) extra.cancelled_at = input.cancelledAt;
  if (input.refundedAt) extra.refunded_at = input.refundedAt;
  const post = (body: Record<string, unknown>) => fetch(`${process.env.SUPABASE_URL}/rest/v1/entitlements?on_conflict=provider,provider_sale_id`, {
    method: "POST",
    headers: { ...headers(), Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  try {
    let res = await post({ ...base, ...extra });
    if (!res.ok && Object.keys(extra).length) res = await post(base); // pre-migration columns missing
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

/**
 * Profile fields beyond voice (20261230000006_crm.sql adds real columns:
 * linkedin_url, website, instagram_url, x_url, headline, goal).
 * Graceful before that migration runs: reads fall back to the copy kept
 * inside voice_profile jsonb, writes keep the jsonb copy always and add
 * the columns when they exist — so nothing typed is ever lost, and the
 * columns take over as the source of truth once present.
 */
const PROFILE_COLUMNS: Record<string, string> = {
  linkedinUrl: "linkedin_url",
  website: "website",
  instagramUrl: "instagram_url",
  xUrl: "x_url",
  headline: "headline",
  goal: "goal",
  bookingUrl: "booking_url",
  paymentUrl: "payment_url",
};

export async function getVoiceProfile(userId: string): Promise<Record<string, string>> {
  if (!configured()) return {};
  const base = `${process.env.SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`;
  try {
    let res = await fetch(
      `${base}&select=voice_profile,display_name,${Object.values(PROFILE_COLUMNS).join(",")}`,
      { headers: headers(), cache: "no-store" },
    );
    if (!res.ok) {
      // Columns not there yet (migration pending): read the jsonb copy.
      res = await fetch(`${base}&select=voice_profile,display_name`, { headers: headers(), cache: "no-store" });
      if (!res.ok) return {};
    }
    const rows = (await res.json()) as Array<Record<string, any>>;
    const row = rows[0] ?? {};
    const merged: Record<string, string> = { ...(row.voice_profile ?? {}), displayName: row.display_name ?? "" };
    for (const [key, col] of Object.entries(PROFILE_COLUMNS)) {
      if (typeof row[col] === "string" && row[col]) merged[key] = row[col];
      else if (typeof merged[key] !== "string") merged[key] = "";
    }
    return merged;
  } catch { return {}; }
}

export async function saveVoiceProfile(userId: string, email: string, profile: Record<string, string>): Promise<boolean> {
  if (!configured()) return false;
  // Preserve server keys (e.g. __workspaces) already in voice_profile.
  let keep: Record<string, unknown> = {};
  try {
    const cur = await fetch(`${process.env.SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=voice_profile`, { headers: headers(), cache: "no-store" });
    const rows = (await cur.json()) as Array<any>;
    const vp = rows[0]?.voice_profile ?? {};
    for (const k of Object.keys(vp)) if (k.startsWith("__")) keep[k] = vp[k];
  } catch {}
  const upsert = (extra: Record<string, unknown>) =>
    fetch(`${process.env.SUPABASE_URL}/rest/v1/profiles?on_conflict=id`, {
      method: "POST",
      headers: { ...headers(), Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({
        id: userId, email, display_name: profile.displayName || null, voice_profile: { ...profile, ...keep }, ...extra,
      }),
      cache: "no-store",
    });
  try {
    const columns: Record<string, string | null> = {};
    for (const [key, col] of Object.entries(PROFILE_COLUMNS)) columns[col] = profile[key] || null;
    let res = await upsert(columns);
    if (!res.ok) res = await upsert({}); // columns missing pre-migration; jsonb copy still saved
    return res.ok;
  } catch { return false; }
}

/** Billing rows for the signed-in user: every plan/payment we know, any status. */
export type BillingRow = {
  plan: string; status: string; provider: string; saleId: string;
  amount: string; amountCents: number | null; currency: string;
  offerCode: string | null; createdAt: string; updatedAt: string;
  expiresAt: string | null; cancelledAt: string | null; refundedAt: string | null;
  invoiceNo: string;
};
const PLAN_AMOUNT: Record<string, string> = { founding: "$49.00 once", monthly: "$9.99 / month", trial: "$0 (free trial)" };
const PLAN_CENTS: Record<string, number> = { founding: 4900, monthly: 999, trial: 0 };
export function money(cents: number | null, currency = "USD"): string {
  if (cents == null) return "";
  const sym = currency === "USD" ? "$" : `${currency} `;
  return `${sym}${(cents / 100).toFixed(2)}`;
}
export async function billingHistory(userId: string, email: string): Promise<BillingRow[]> {
  if (!configured()) return [];
  const where = `or=(user_id.eq.${userId},email.ilike.${encodeURIComponent(email)})`;
  const get = (cols: string) => fetch(
    `${process.env.SUPABASE_URL}/rest/v1/entitlements?${where}&select=${cols}&order=created_at.desc&limit=50`,
    { headers: headers(), cache: "no-store" });
  try {
    let res = await get("plan,status,provider,provider_sale_id,created_at,updated_at,expires_at,amount_cents,currency,offer_code,cancelled_at,refunded_at");
    if (!res.ok) res = await get("plan,status,provider,provider_sale_id,created_at,updated_at,expires_at");
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<any>;
    return rows.map((r) => {
      const cents = r.amount_cents ?? (r.provider === "manual" || r.provider === "trial" ? 0 : PLAN_CENTS[r.plan] ?? null);
      return {
        plan: r.plan, status: r.status, provider: r.provider,
        saleId: r.provider_sale_id,
        amount: r.amount_cents != null || r.provider === "manual" || r.provider === "trial" ? money(cents, r.currency || "USD") + (r.provider === "manual" ? " (free grant)" : "") : (PLAN_AMOUNT[r.plan] || money(cents)),
        amountCents: cents, currency: r.currency || "USD",
        offerCode: r.offer_code ?? null,
        createdAt: r.created_at, updatedAt: r.updated_at || r.created_at,
        expiresAt: r.expires_at, cancelledAt: r.cancelled_at ?? null, refundedAt: r.refunded_at ?? null,
        invoiceNo: invoiceNumber(r.created_at, r.provider_sale_id),
      };
    });
  } catch { return []; }
}
export type BillingEvent = { event: string; detail: string; at: string; amount: string; saleId: string };
/** Log one billing activity event (payment, cancel, refund...). Never throws. */
export async function recordBillingEvent(input: { email: string; provider?: string; saleId?: string; event: string; detail?: string; amountCents?: number | null }): Promise<void> {
  if (!configured()) return;
  try {
    await fetch(`${process.env.SUPABASE_URL}/rest/v1/billing_events`, {
      method: "POST", headers: headers(), cache: "no-store",
      body: JSON.stringify({ email: input.email.toLowerCase(), provider: input.provider || "gumroad", provider_sale_id: input.saleId || null, event: input.event, detail: input.detail || null, amount_cents: input.amountCents ?? null }),
    });
  } catch { /* activity log must never break a payment */ }
}
/** Full billing activity: logged events + derived history from every row. */
export async function billingActivity(userId: string, email: string, rows: BillingRow[]): Promise<BillingEvent[]> {
  const derived: BillingEvent[] = [];
  for (const b of rows) {
    derived.push({ event: b.plan === "trial" ? "trial_started" : "payment", detail: `${b.plan} via ${b.provider}`, at: b.createdAt, amount: b.amount, saleId: b.saleId });
    if (b.cancelledAt) derived.push({ event: "cancelled", detail: `${b.plan} subscription cancelled`, at: b.cancelledAt, amount: "", saleId: b.saleId });
    else if (b.status === "cancelled") derived.push({ event: "cancelled", detail: `${b.plan} cancelled`, at: b.updatedAt, amount: "", saleId: b.saleId });
    if (b.refundedAt) derived.push({ event: "refunded", detail: `${b.plan} refunded`, at: b.refundedAt, amount: b.amount, saleId: b.saleId });
    else if (b.status === "refunded") derived.push({ event: "refunded", detail: `${b.plan} refunded / revoked`, at: b.updatedAt, amount: b.amount, saleId: b.saleId });
    if (b.status === "expired") derived.push({ event: "expired", detail: `${b.plan} ended`, at: b.expiresAt || b.updatedAt, amount: "", saleId: b.saleId });
  }
  let logged: BillingEvent[] = [];
  if (configured()) {
    try {
      const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/billing_events?or=(user_id.eq.${userId},email.ilike.${encodeURIComponent(email)})&select=event,detail,amount_cents,provider_sale_id,created_at&order=created_at.desc&limit=100`, { headers: headers(), cache: "no-store" });
      if (res.ok) logged = ((await res.json()) as Array<any>).map((r) => ({ event: r.event, detail: r.detail || "", at: r.created_at, amount: money(r.amount_cents), saleId: r.provider_sale_id || "" }));
    } catch { /* derived history still shows */ }
  }
  const seen = new Set<string>();
  return [...logged, ...derived]
    .filter((e) => { const k = `${e.event}|${e.saleId}|${e.at.slice(0, 16)}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60);
}
/** Recent credit spends: 1 credit = 1 silent-client check. */
export async function creditHistory(userId: string): Promise<Array<{ at: string; kind: string }>> {
  if (!configured()) return [];
  try {
    const url = `${process.env.SUPABASE_URL}/rest/v1/usage_events?user_id=eq.${userId}&kind=eq.diagnosis&select=created_at,kind&order=created_at.desc&limit=20`;
    const res = await fetch(url, { headers: headers(), cache: "no-store" });
    if (!res.ok) return [];
    return ((await res.json()) as Array<any>).map((r) => ({ at: r.created_at, kind: r.kind }));
  } catch { return []; }
}
/** Refund request lands in feedback (admin reads it). Reason required. */
export async function saveRefundRequest(email: string, reason: string, detail: string): Promise<boolean> {
  if (!configured()) return false;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/feedback`, {
      method: "POST", headers: headers(), cache: "no-store",
      body: JSON.stringify({ email, message: `[REFUND REQUEST] Reason: ${reason}\n${detail}`.slice(0, 2000) }),
    });
    return res.ok;
  } catch { return false; }
}
/** Delete the user's own saved data (not the auth account, not billing rows). */
export async function deleteUserData(userId: string): Promise<boolean> {
  if (!configured()) return false;
  const tables = ["clients", "followups", "revivals", "usage_events", "google_connections", "outcome_events"];
  let ok = true;
  for (const t of tables) {
    try {
      const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${t}?user_id=eq.${userId}`, {
        method: "DELETE", headers: headers(), cache: "no-store",
      });
      if (!res.ok && res.status !== 404) ok = false;
    } catch { ok = false; }
  }
  return ok;
}

/**
 * Store Terms acceptance (timestamp + version + source) on the profile.
 * Writes the dedicated columns when migration 000011 has run; always also
 * merges into voice_profile.__terms so the record exists either way.
 */
export async function recordTermsAcceptance(
  user: { id: string; email: string },
  version: string,
  source: string,
): Promise<boolean> {
  if (!configured()) return false;
  const acceptedAt = new Date().toISOString();
  try {
    let voice: Record<string, unknown> = {};
    try {
      const cur = await fetch(
        `${process.env.SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}&select=voice_profile`,
        { headers: headers(), cache: "no-store" },
      );
      const rows = (await cur.json()) as Array<any>;
      if (rows[0]?.voice_profile && typeof rows[0].voice_profile === "object") voice = rows[0].voice_profile;
    } catch {}
    const body: Record<string, unknown> = {
      id: user.id,
      email: user.email,
      voice_profile: { ...voice, __terms: { version, acceptedAt, source } },
      terms_accepted_at: acceptedAt,
      terms_version: version,
    };
    let res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/profiles?on_conflict=id`, {
      method: "POST",
      headers: { ...headers(), Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    if (!res.ok) {
      // Columns missing pre-migration: jsonb copy still records acceptance.
      delete body.terms_accepted_at;
      delete body.terms_version;
      res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/profiles?on_conflict=id`, {
        method: "POST",
        headers: { ...headers(), Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify(body),
        cache: "no-store",
      });
    }
    return res.ok;
  } catch {
    return false;
  }
}
