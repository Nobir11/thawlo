import { createHash } from "crypto";
/**
 * Promo codes. A promo NEVER grants access by itself.
 * Flow: validate here -> checkout on Gumroad with ?offer_code=CODE
 * -> access only from the verified Gumroad webhook license check.
 * Card truth (verified 2026-12-29): at $0 total (100% off) Gumroad
 * shows NO card field. Keep customer codes at 99% max so a small
 * charge remains and a card is required; 100% is test-only.
 */
export type PromoPlan = "monthly" | "founding" | "both";
export type Promo = {
  code: string; percentOff: number; plan: PromoPlan;
  maxUses: number | null; usesCount: number; expiresAt: string | null; active: boolean;
};
export const PRICES = { monthly: 9.99, founding: 49 } as const;
export const PROMO_CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

function configured() { return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY); }
function headers() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

/** Generic result: caller must not reveal which check failed (no enumeration). */
export async function lookupPromo(rawCode: string): Promise<Promo | null> {
  const code = rawCode.trim().toUpperCase();
  if (!PROMO_CODE_RE.test(code) || !configured()) return null;
  try {
    const url = `${process.env.SUPABASE_URL}/rest/v1/promo_codes?code=eq.${encodeURIComponent(code)}&select=code,percent_off,plan,max_uses,uses_count,expires_at,active&limit=1`;
    const res = await fetch(url, { headers: headers(), cache: "no-store" });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    const r = rows[0];
    if (!r) return null;
    return {
      code: String(r.code), percentOff: Number(r.percent_off),
      plan: (["monthly", "founding", "both"].includes(String(r.plan)) ? String(r.plan) : "both") as PromoPlan,
      maxUses: r.max_uses == null ? null : Number(r.max_uses),
      usesCount: Number(r.uses_count || 0),
      expiresAt: r.expires_at ? String(r.expires_at) : null,
      active: r.active === true,
    };
  } catch { return null; }
}

export function promoUsable(p: Promo | null, plan: "monthly" | "founding"): p is Promo {
  if (!p || !p.active) return false;
  if (!(p.percentOff >= 1 && p.percentOff <= 100)) return false;
  if (p.plan !== "both" && p.plan !== plan) return false;
  if (p.expiresAt && new Date(p.expiresAt).getTime() <= Date.now()) return false;
  if (p.maxUses != null && p.usesCount >= p.maxUses) return false;
  return true;
}

export function discounted(plan: "monthly" | "founding", percentOff: number): number {
  return Math.round(PRICES[plan] * (100 - percentOff)) / 100;
}

/**
 * Record a promo use after a VERIFIED Gumroad sale. Atomic in SQL via
 * claim_promo_use (unique sale_id + guarded increment). Graceful when
 * the migration has not run yet: returns false, sale still grants.
 */
export async function claimPromoUse(code: string, saleId: string, email: string, plan: string): Promise<boolean> {
  const clean = code.trim().toUpperCase();
  if (!PROMO_CODE_RE.test(clean) || !configured() || !saleId) return false;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/claim_promo_use`, {
      method: "POST", headers: headers(), cache: "no-store",
      body: JSON.stringify({ p_code: clean, p_sale_id: saleId.slice(0, 200), p_email: email.slice(0, 200), p_plan: plan }),
    });
    if (!res.ok) return false;
    return (await res.json()) === true;
  } catch { return false; }
}


/** Log a validate attempt / checkout click. IP stored only as salted hash. Graceful pre-migration. */
export async function logPromoAttempt(code: string, plan: string, kind: "validate" | "checkout_click", valid: boolean, ip: string): Promise<void> {
  if (!configured()) return;
  const clean = code.trim().toUpperCase().slice(0, 32);
  if (!clean) return;
  const ipHash = createHash("sha256").update(`${process.env.SUPABASE_SERVICE_ROLE_KEY}:${ip}`).digest("hex").slice(0, 32);
  try {
    await fetch(`${process.env.SUPABASE_URL}/rest/v1/promo_attempts`, {
      method: "POST", headers: headers(), cache: "no-store",
      body: JSON.stringify({ code: clean, plan, kind, valid, ip_hash: ipHash }),
    });
  } catch { /* tracking must never break checkout */ }
}

/** Attach sale amount/percent to a claimed promo use (revenue tracking). */
export async function recordPromoAmount(saleId: string, amountCents: number | null, percentOff: number | null): Promise<void> {
  if (!configured() || !saleId) return;
  try {
    await fetch(`${process.env.SUPABASE_URL}/rest/v1/promo_uses?sale_id=eq.${encodeURIComponent(saleId)}`, {
      method: "PATCH", headers: headers(), cache: "no-store",
      body: JSON.stringify({ amount_cents: amountCents, percent_off: percentOff }),
    });
  } catch { /* graceful pre-migration */ }
}
