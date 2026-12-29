import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { deterministicDiagnosis } from "@/lib/deterministic";
import { runDiagnosis, llmConfigured } from "@/lib/providers";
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
    const within = await checkDailyFree(ip, 1);
    if (!within) {
      gated = true;
      gateNotice = "That was today's free full check. Start the 7-day free trial, no card. Bring back 5 clients and get message 2, message 3, the helpful note, and replies for \"too much\" or \"later\".";
    }
  }
  if (!rl.allowed && !entitlement) {
    gated = true;
    gateNotice = gateNotice || "Many checks from this connection. Your answer is below. Sign in or start the free trial for the full version.";
  }

  const hash = createHash("sha256").update(enriched.toLowerCase().replace(/\s+/g, " ")).digest("hex");
  let result: Diagnosis | null = null;
  let source: DiagnoseResponse["source"] = "deterministic";
  let provider: string | undefined;

  if (!gated) {
    const cachedRaw = await cacheGet(hash);
    if (cachedRaw) {
      try { result = JSON.parse(cachedRaw) as Diagnosis; source = "cache"; } catch { /* recompute */ }
    }
    if (!result) {
      const cap = Number(process.env.DAILY_RUN_CAP || 2000);
      const runsToday = await incrementDailyRuns();
      if (Number.isFinite(cap) && cap > 0 && runsToday > cap) {
        result = deterministicDiagnosis(trimmed);
        source = "deterministic";
      } else {
        const run = await runDiagnosis(enriched);
        result = run.result; source = run.source; provider = run.provider;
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
    const saved = { ...result, _meta: { source, provider: provider ?? null, baseScore } };
    revivalId = await saveRevival(user.id, saved, result.score, result.verdict);
    if (entitlement) await recordUsage(entitlement);
    else await recordUsage({ plan: "trial", runsPerMonth: 0, email: user.email, userId: user.id, expiresAt: null }, "diagnosis_free");
  }

  const payload: DiagnoseResponse = {
    status: "complete",
    source,
    cached: source === "cache",
    provider,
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
