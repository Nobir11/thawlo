import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { deterministicDiagnosis } from "@/lib/deterministic";
import { runDiagnosis, llmConfigured, type BrainCategory } from "@/lib/providers";
import { checkRateLimit, checkDailyFree, cacheGet, cacheSet, incrementDailyRuns } from "@/lib/store";
import type { DiagnoseResponse, Diagnosis } from "@/lib/types";
import { verifyUser, getEntitlement, quotaFor, usageCounts, recordUsage, saveRevival } from "@/lib/entitlement";
import { fetchUserCalibration, applyCalibration } from "@/lib/outcome-learning";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CHARS = 12_000;
const MIN_CHARS = 40;

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

async function verifyTurnstile(token: string | undefined, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      cache: "no-store",
    });
    const data = (await res.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch { return false; }
}

async function freeCheckUsed(ipHash: string): Promise<boolean> {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return !(await checkDailyFree(ipHash, 1));
  try {
    const r = await fetch(`${url}/rest/v1/usage_events?kind=eq.free_check_ip&email=eq.ip:${ipHash}&select=id&limit=1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store" });
    if (!r.ok) return !(await checkDailyFree(ipHash, 1));
    const rows = await r.json();
    return Array.isArray(rows) && rows.length > 0;
  } catch { return !(await checkDailyFree(ipHash, 1)); }
}
async function markFreeCheck(ipHash: string) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    await fetch(`${url}/rest/v1/usage_events`, { method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email: `ip:${ipHash}`, kind: "free_check_ip" }), cache: "no-store" });
  } catch {}
}
function clean(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Gate = still a real result, but only the first touch. Trial unlocks the rest. */
function gatedResult(result: Diagnosis): Diagnosis {
  return {
    ...result,
    touches: result.touches.slice(0, 1),
    objections: [],
    reentryAsset: { ...result.reentryAsset, outline: result.reentryAsset.outline.slice(0, 1) },
  };
}

/**
 * Diagnosis admission. Rule #1: a result ALWAYS comes back.
 * - Anonymous: 1 full free result per IP per day, then gated preview + trial CTA.
 * - Signed-in free: 3 full per day, then gated.
 * - Trial/sprint/monthly/founding: daily + period quota, server-enforced.
 * - Rate/daily caps degrade to instant deterministic result, never a bare limit message.
 */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }

  const thread = clean(body.thread, MAX_CHARS * 2);
  if (thread.length < MIN_CHARS) {
    return NextResponse.json({ error: `Paste a bit more of the chat (at least ${MIN_CHARS} letters), or tap a sample.` }, { status: 400 });
  }
  const offer = clean(body.offer, 500);
  const voice = clean(body.voice, 2000);
  const details = clean(body.details, 1000);
  const trimmed = thread.slice(-MAX_CHARS);
  const enriched = [
    trimmed,
    offer ? `\n[My offer: ${offer}]` : "",
    details ? `\n[Extra context: ${details}]` : "",
    voice ? `\n[My voice sample: ${voice}]` : "",
  ].join("");
  const ip = clientIp(req);

  const human = await verifyTurnstile(clean(body.turnstileToken, 4000) || undefined, ip);
  if (!human) return NextResponse.json({ error: "Bot check failed. Refresh and try again." }, { status: 403 });

  // Abuse ceiling only (high). Hitting it still returns a deterministic result.
  const rl = await checkRateLimit(ip, Number(process.env.RATE_LIMIT_PER_HOUR || 30));
  const user = await verifyUser(req);
  const entitlement = user ? await getEntitlement(req) : null;

  let gated = false;
  let gateNotice = "";
  if (entitlement) {
    const quota = quotaFor(entitlement);
    const usage = await usageCounts(entitlement.userId);
    const periodUsed = entitlement.plan === "trial" || entitlement.expiresAt ? usage.total : usage.month;
    if (usage.today >= quota.daily) {
      gated = true;
      gateNotice = `You used today's limit (${quota.daily} a day on your plan). It starts again at midnight UTC. Your answer is below.`;
    } else if (periodUsed >= quota.period) {
      gated = true;
      gateNotice = `You used your plan limit (${quota.period} ${quota.periodLabel}). Upgrade to bring back more clients. Your answer is below.`;
    }
  } else if (user) {
    const within = await checkDailyFree(`user:${user.id}`, 3);
    if (!within) {
      gated = true;
      gateNotice = "That was your free checks for today. Start the 7-day free trial. Bring back 5 clients, no card. Get all 3 messages.";
    }
  } else {
    // STRICT: 1 free check per IP, server-side in Supabase usage_events
    // (hashed IP, no raw IP stored). Second anonymous check = login popup.
    const ipHash = createHash("sha256").update(`thawlo-ip:${ip}`).digest("hex").slice(0, 32);
    const used = await freeCheckUsed(ipHash);
    if (used) {
      return NextResponse.json({ error: "Your free check is used. Sign in to continue.", loginRequired: true }, { status: 402 });
    }
    await markFreeCheck(ipHash);
  }
  if (!rl.allowed && !entitlement) {
    gated = true;
    gateNotice = gateNotice || "Many checks from this connection. Your answer is below. Sign in or start the free trial for the full version.";
  }

  // Brain category from REAL entitlement only, never client-sent plan:
  // premium (monthly/founding/owner) = 1, trial = 3, free/anonymous = 4.
  const category: BrainCategory = entitlement
    ? entitlement.plan === "trial" ? 3 : 1
    : 4;
  const hash = createHash("sha256").update(`cat${category}:` + enriched.toLowerCase().replace(/\s+/g, " ")).digest("hex");
  let result: Diagnosis | null = null;
  let source: DiagnoseResponse["source"] = "deterministic";
  let provider: string | undefined;
  let categoryUsed: BrainCategory = category;
  let engine = "deterministic";

  if (!gated) {
    const cachedRaw = await cacheGet(hash);
    if (cachedRaw) {
      try { result = JSON.parse(cachedRaw) as Diagnosis; source = "cache"; engine = "cache"; } catch { /* recompute */ }
    }
    if (!result) {
      const cap = Number(process.env.DAILY_RUN_CAP || 2000);
      const runsToday = await incrementDailyRuns();
      if (Number.isFinite(cap) && cap > 0 && runsToday > cap) {
        result = deterministicDiagnosis(trimmed);
        source = "deterministic";
      } else {
        const run = await runDiagnosis(enriched, category);
        result = run.result; source = run.source; provider = run.provider;
        categoryUsed = run.category; engine = run.engine;
        await cacheSet(hash, JSON.stringify(result));
      }
    }
  } else {
    result = deterministicDiagnosis(trimmed);
  }

  // Feedback learning: nudge the score by this user's own reply history
  // (bounded +/-10, lib/outcome-learning.ts). Applied AFTER the shared
  // cache read/write so the cache stays user-neutral; anonymous = no nudge.
  // Any failure inside returns adjustment 0, never a broken result.
  const baseScore = result.score;
  if (user) {
    result = applyCalibration(result, await fetchUserCalibration(user.id));
  }

  let revivalId: string | null = null;
  if (user && !gated) {
    // _meta keeps the saved row trainable: what predicted, from where.
    const saved = { ...result, _meta: { source, provider: provider ?? null, category: categoryUsed, engine, baseScore } };
    revivalId = await saveRevival(user.id, saved, result.score, result.verdict);
    if (entitlement) await recordUsage(entitlement);
    else await recordUsage({ plan: "trial", runsPerMonth: 0, email: user.email, userId: user.id, expiresAt: null }, "diagnosis_free");
  }

  const payload: DiagnoseResponse = {
    status: "complete",
    source,
    cached: source === "cache",
    provider,
    category: categoryUsed,
    engine,
    gated,
    revivalId,
    notice: gated
      ? gateNotice
      : source === "deterministic" && llmConfigured()
        ? "The AI is busy right now. This is the instant answer. Try again in a few minutes for the full AI answer."
        : undefined,
    result: gated ? gatedResult(result) : result,
  };
  return NextResponse.json(payload);
}
