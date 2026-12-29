/**
 * Rate limit + input-hash cache + daily counter.
 * Uses Upstash Redis REST when UPSTASH_REDIS_REST_URL/TOKEN are set,
 * otherwise per-instance in-memory fallbacks (fine for local/dev and a
 * single warm instance; use Upstash in production so limits hold
 * across serverless instances).
 */

const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
export const upstashConfigured = Boolean(upstashUrl && upstashToken);

async function redis(command: (string | number)[]): Promise<unknown> {
  const res = await fetch(upstashUrl!, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${upstashToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`upstash ${res.status}`);
  const data = (await res.json()) as { result?: unknown };
  return data.result;
}

// --- in-memory fallbacks (module scope = per instance) ---
const memHits = new Map<string, { count: number; resetAt: number }>();
const memCache = new Map<string, { value: string; expiresAt: number }>();
let memDay = "";
let memDayCount = 0;

export async function checkRateLimit(
  ip: string,
  limitPerHour: number,
): Promise<{ allowed: boolean; remaining: number }> {
  const key = `thawlo:rl:${ip}`;
  if (upstashConfigured) {
    try {
      const count = Number(await redis(["INCR", key]));
      if (count === 1) await redis(["EXPIRE", key, 3600]);
      return { allowed: count <= limitPerHour, remaining: Math.max(0, limitPerHour - count) };
    } catch {
      // fall through to memory rather than failing the request
    }
  }
  const now = Date.now();
  const entry = memHits.get(key);
  if (!entry || entry.resetAt < now) {
    memHits.set(key, { count: 1, resetAt: now + 3600_000 });
    return { allowed: true, remaining: limitPerHour - 1 };
  }
  entry.count += 1;
  return { allowed: entry.count <= limitPerHour, remaining: Math.max(0, limitPerHour - entry.count) };
}

export async function cacheGet(hash: string): Promise<string | null> {
  const key = `thawlo:diag:${hash}`;
  if (upstashConfigured) {
    try {
      const v = await redis(["GET", key]);
      if (typeof v === "string") return v;
    } catch { /* memory fallback below */ }
  }
  const hit = memCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  return null;
}

export async function cacheSet(hash: string, value: string): Promise<void> {
  const key = `thawlo:diag:${hash}`;
  memCache.set(key, { value, expiresAt: Date.now() + 24 * 3600_000 });
  if (memCache.size > 500) memCache.delete(memCache.keys().next().value as string);
  if (upstashConfigured) {
    try { await redis(["SET", key, value, "EX", 86400]); } catch { /* non-fatal */ }
  }
}

/** Increments today's run counter and returns the new total. */
export async function incrementDailyRuns(): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  if (upstashConfigured) {
    try {
      const key = `thawlo:runs:${day}`;
      const count = Number(await redis(["INCR", key]));
      if (count === 1) await redis(["EXPIRE", key, 90000]);
      return count;
    } catch { /* memory fallback below */ }
  }
  if (memDay !== day) { memDay = day; memDayCount = 0; }
  memDayCount += 1;
  return memDayCount;
}


/** One full free result per IP per day (anonymous). Returns true if this is within the free allowance. */
export async function checkDailyFree(ip: string, limit = 1): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const key = `thawlo:free:${day}:${ip}`;
  if (upstashConfigured) {
    try {
      const count = Number(await redis(["INCR", key]));
      if (count === 1) await redis(["EXPIRE", key, 90000]);
      return count <= limit;
    } catch { /* memory fallback */ }
  }
  const entry = memHits.get(key);
  const now = Date.now();
  if (!entry || entry.resetAt < now) {
    memHits.set(key, { count: 1, resetAt: now + 86400_000 });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}
