import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { deterministicDiagnosis } from "@/lib/deterministic";
import { runDiagnosis, llmConfigured } from "@/lib/providers";
import { checkRateLimit, cacheGet, cacheSet, incrementDailyRuns } from "@/lib/store";
import type { DiagnoseResponse } from "@/lib/types";
import { getEntitlement, monthlyUsage, recordUsage } from "@/lib/entitlement";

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
  if (!secret) return true; // env-gated: skipped when unset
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
  } catch {
    return false;
  }
}

/**
 * Admission + diagnosis.
 * Order: validate -> Turnstile (if configured) -> per-IP rate limit ->
 * input-hash cache -> daily run cap -> LLM router / deterministic.
 * When the daily cap is hit we still return the instant deterministic
 * pre-diagnosis plus an honest queue/waitlist admission shape
 * ({ status, queue: { position, etaMinutes } }). With QStash configured
 * (QSTASH_TOKEN + APP_URL) a worker route can consume that same shape;
 * see README "Queue" — until that worker exists we never claim a job
 * was enqueued.
 */
export async function POST(req: Request) {
  let body: { thread?: unknown; turnstileToken?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const thread = typeof body.thread === "string" ? body.thread.trim() : "";
  if (thread.length < MIN_CHARS) {
    return NextResponse.json(
      { error: `Paste a bit more of the thread (at least ${MIN_CHARS} characters).` },
      { status: 400 },
    );
  }
  const trimmed = thread.slice(-MAX_CHARS);
  const ip = clientIp(req);

  const human = await verifyTurnstile(
    typeof body.turnstileToken === "string" ? body.turnstileToken : undefined,
    ip,
  );
  if (!human) {
    return NextResponse.json({ error: "Bot check failed. Refresh and try again." }, { status: 403 });
  }

  // Paid users (verified Supabase JWT + active entitlement) skip the free
  // per-IP limit and are bounded by their monthly run cap instead.
  // Unconfigured Supabase = everyone is on the free path, as before.
  const entitlement = await getEntitlement(req);
  if (entitlement) {
    const used = await monthlyUsage(entitlement.userId);
    if (used !== null && used >= entitlement.runsPerMonth) {
      return NextResponse.json(
        { error: `Monthly limit reached (${entitlement.runsPerMonth} runs). It resets on the 1st.` },
        { status: 429 },
      );
    }
  }

  const limit = Number(process.env.RATE_LIMIT_PER_HOUR || 3);
  const rl = entitlement
    ? { allowed: true }
    : await checkRateLimit(ip, Number.isFinite(limit) && limit > 0 ? limit : 3);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Free limit reached for this hour. Try again later, or claim founding access for more runs." },
      { status: 429, headers: { "Retry-After": "3600" } },
    );
  }

  const hash = createHash("sha256")
    .update(trimmed.toLowerCase().replace(/\s+/g, " "))
    .digest("hex");

  const cachedRaw = await cacheGet(hash);
  if (cachedRaw) {
    try {
      const result = JSON.parse(cachedRaw);
      const payload: DiagnoseResponse = { status: "complete", source: "cache", cached: true, result };
      return NextResponse.json(payload);
    } catch { /* corrupted cache entry: recompute */ }
  }

  const cap = Number(process.env.DAILY_RUN_CAP || 500);
  const runsToday = await incrementDailyRuns();
  if (Number.isFinite(cap) && cap > 0 && runsToday > cap) {
    const overflow = runsToday - cap;
    const payload: DiagnoseResponse = {
      status: process.env.QSTASH_TOKEN ? "queued" : "waitlist",
      source: "deterministic",
      cached: false,
      notice:
        "Today's full diagnoses are capped to keep quality high. Your instant pre-diagnosis is below. Join the list and founding price stays locked.",
      result: deterministicDiagnosis(trimmed),
      queue: { position: overflow, etaMinutes: Math.max(2, Math.ceil(overflow / 10)) },
    };
    return NextResponse.json(payload, { status: 202 });
  }

  const { result, source, provider } = await runDiagnosis(trimmed);
  await cacheSet(hash, JSON.stringify(result));
  if (entitlement) await recordUsage(entitlement);

  const payload: DiagnoseResponse = {
    status: "complete",
    source,
    cached: false,
    provider,
    notice:
      source === "deterministic" && llmConfigured()
        ? "AI providers are busy, so this is the instant rule-based diagnosis. Run it again in a few minutes for the full version."
        : undefined,
    result,
  };
  return NextResponse.json(payload);
}
