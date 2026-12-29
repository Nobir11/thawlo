/** Shared API hardening: client IP, sliding-window rate limit, body caps. */
const buckets = new Map<string, { count: number; reset: number }>();

export function clientIp(req: Request): string {
  // Vercel sets x-forwarded-for; take first hop only, cap length.
  const fwd = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 64);
  if (/^[0-9a-fA-F.:]+$/.test(fwd)) return fwd;
  const real = (req.headers.get("x-real-ip") || "").trim().slice(0, 64);
  return /^[0-9a-fA-F.:]+$/.test(real) ? real : "unknown";
}

/** Returns true when within limit. Per-instance memory; pair with Upstash in prod. */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  }
  const cur = buckets.get(key);
  if (!cur || cur.reset < now) { buckets.set(key, { count: 1, reset: now + windowMs }); return true; }
  cur.count++;
  return cur.count <= limit;
}

export async function readJsonCapped(req: Request, maxBytes = 8192): Promise<Record<string, unknown> | null> {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > maxBytes) return null;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return null;
    const data = JSON.parse(text) as unknown;
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch { return null; }
}

export const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
export function cleanEmail(v: unknown): string {
  const email = typeof v === "string" ? v.trim().toLowerCase().slice(0, 200) : "";
  return EMAIL_RE.test(email) ? email : "";
}
