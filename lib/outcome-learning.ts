import type { Diagnosis } from "./types";

/**
 * Feedback learning: per-user score calibration from real outcomes.
 *
 * Honest scope: this does NOT train or fine-tune any model. It learns one
 * small thing per user: "do this user's silent clients reply more or less
 * often than the score predicted?" The answer nudges future scores by a
 * bounded amount (+/-10 max), with shrinkage so a handful of outcomes
 * barely moves anything. See docs/ai-brain.md for the full loop + limits.
 *
 * Data source, in order:
 *  1. public.outcome_events (migration 20261230000007, optional) - one row
 *     per status change, with the score that was predicted at the time.
 *  2. public.revivals status (replied/closed) - works today, no migration.
 * Both are read server-side with the service role; any failure = no
 * adjustment, never a broken diagnosis.
 *
 * Trainable record shape (what a future model could learn from):
 *  { user_id, revival_id, outcome, previous_status, predicted_score,
 *    signals: {daysSilent,lastSender,unansweredQuestion,priceMentioned},
 *    features: {source, provider, baseScore, scoreAdjustment}, created_at }
 * Only `replied` vs `closed` count as resolved outcomes. `sent` is
 * exposure (we do not yet know the result) and `draft` is nothing.
 */

export type OutcomeStatus = "draft" | "sent" | "replied" | "closed";

export interface OutcomeRecord {
  status: OutcomeStatus;
  /** Score shown to the user when this client was checked (0-100). */
  predictedScore: number | null;
  createdAt?: string | null;
}

export interface ScoreCalibration {
  /** Weighted resolved outcomes (replied + closed) behind the adjustment. */
  samples: number;
  replied: number;
  closed: number;
  /** Bounded nudge applied to future scores, -10..+10. */
  adjustment: number;
  /** Observed reply share among resolved outcomes, 0..1, or null. */
  replyRate: number | null;
}

export const MAX_ADJUSTMENT = 10;
const MIN_SAMPLES = 3; // below this, adjustment stays 0
const SHRINKAGE = 8; // pseudo-samples pulling the nudge toward 0
const HALF_LIFE_DAYS = 180; // older outcomes count less

function weight(createdAt?: string | null, now = Date.now()): number {
  if (!createdAt) return 1;
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t) || t >= now) return 1;
  const ageDays = (now - t) / 86_400_000;
  return Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
}

/**
 * Calibration = how far reality ran from prediction, shrunk and bounded.
 * residual = observed reply rate - average predicted chance.
 * adjustment = clamp(round(residual * 20 * n/(n+8)), -10, +10)
 * Example: 10 resolved, 60% replied, scores predicted 40% on average
 *   -> residual +0.20 -> +20*0.20*10/18 = +2. Small on purpose.
 */
export function computeCalibration(
  outcomes: OutcomeRecord[],
  now = Date.now(),
): ScoreCalibration {
  let replied = 0;
  let closed = 0;
  let predictedSum = 0;
  let predictedWeight = 0;
  for (const o of outcomes) {
    if (o.status !== "replied" && o.status !== "closed") continue;
    const w = weight(o.createdAt, now);
    if (o.status === "replied") replied += w;
    else closed += w;
    if (typeof o.predictedScore === "number" && Number.isFinite(o.predictedScore)) {
      predictedSum += w * (Math.max(0, Math.min(100, o.predictedScore)) / 100);
      predictedWeight += w;
    }
  }
  const samples = replied + closed;
  const replyRate = samples > 0 ? replied / samples : null;
  let adjustment = 0;
  if (samples >= MIN_SAMPLES && replyRate !== null) {
    // No stored scores (very old rows): assume scores predicted 50%.
    const predicted = predictedWeight > 0 ? predictedSum / predictedWeight : 0.5;
    const residual = replyRate - predicted;
    const raw = residual * 20 * (samples / (samples + SHRINKAGE));
    adjustment = Math.max(-MAX_ADJUSTMENT, Math.min(MAX_ADJUSTMENT, Math.round(raw)));
  }
  return {
    samples: Math.round(samples * 10) / 10,
    replied: Math.round(replied * 10) / 10,
    closed: Math.round(closed * 10) / 10,
    adjustment,
    replyRate,
  };
}

function verdictForScore(score: number): string {
  if (score >= 70) return "Good chance. Message them this week.";
  if (score >= 45) return "Silent, not lost. Worth 3 messages.";
  if (score >= 25) return "Low chance. Try once, then let go.";
  return "Very low chance. Send once. Expect little.";
}

function band(score: number): number {
  return score >= 70 ? 3 : score >= 45 ? 2 : score >= 25 ? 1 : 0;
}

/**
 * Apply the bounded nudge. Keeps the model's verdict unless the nudge
 * crosses a band, where the old verdict would contradict the new score.
 * Records baseScore/adjustment on the result so the saved revival stays
 * a clean training row (predicted vs actual, adjustment visible).
 */
export function applyCalibration(
  result: Diagnosis,
  calibration: ScoreCalibration,
): Diagnosis {
  const adj = calibration.adjustment;
  if (!adj) return result;
  const score = Math.max(0, Math.min(100, result.score + adj));
  return {
    ...result,
    score,
    verdict: band(score) !== band(result.score) ? verdictForScore(score) : result.verdict,
    scoreAdjustment: adj,
    calibrationSamples: Math.round(calibration.samples),
  };
}

// --- server-side data access (graceful: every failure means "no data") ---

function configured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}
function headers(): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

async function getJson(url: string): Promise<unknown[] | null> {
  try {
    const res = await fetch(url, { headers: headers(), cache: "no-store" });
    if (!res.ok) return null; // e.g. outcome_events migration not run yet
    const data = (await res.json()) as unknown;
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

/** This user's past outcomes: outcome_events first, revivals as fallback. */
export async function fetchUserOutcomes(userId: string): Promise<OutcomeRecord[]> {
  if (!configured() || !userId) return [];
  const base = process.env.SUPABASE_URL;
  const events = await getJson(
    `${base}/rest/v1/outcome_events?user_id=eq.${encodeURIComponent(userId)}` +
      `&outcome=in.(replied,closed)&select=outcome,predicted_score,created_at` +
      `&order=created_at.desc&limit=200`,
  );
  if (events && events.length) {
    // Latest resolved outcome per revival wins is approximated by taking
    // rows as-is; status changes are rare and the nudge is bounded anyway.
    return events.map((r) => {
      const row = r as { outcome: OutcomeStatus; predicted_score: number | null; created_at: string };
      return { status: row.outcome, predictedScore: row.predicted_score, createdAt: row.created_at };
    });
  }
  const revivals = await getJson(
    `${base}/rest/v1/revivals?user_id=eq.${encodeURIComponent(userId)}` +
      `&status=in.(replied,closed)&select=status,score,created_at` +
      `&order=created_at.desc&limit=200`,
  );
  if (!revivals) return [];
  return revivals.map((r) => {
    const row = r as { status: OutcomeStatus; score: number | null; created_at: string };
    return { status: row.status, predictedScore: row.score, createdAt: row.created_at };
  });
}

export async function fetchUserCalibration(userId: string): Promise<ScoreCalibration> {
  return computeCalibration(await fetchUserOutcomes(userId));
}

/** Current status/score/signals of one revival, for outcome recording. */
export async function fetchRevivalContext(
  userId: string,
  revivalId: string,
): Promise<{ status: string; score: number | null; signals: unknown } | null> {
  if (!configured()) return null;
  const rows = await getJson(
    `${process.env.SUPABASE_URL}/rest/v1/revivals?id=eq.${encodeURIComponent(revivalId)}` +
      `&user_id=eq.${encodeURIComponent(userId)}&select=status,score,diagnosis&limit=1`,
  );
  const row = rows?.[0] as
    | { status: string; score: number | null; diagnosis?: { signals?: unknown } }
    | undefined;
  if (!row) return null;
  return { status: row.status, score: row.score, signals: row.diagnosis?.signals ?? {} };
}

/**
 * Append one trainable outcome row. Returns false (silently) when the
 * optional migration has not run; revivals.status remains the record.
 */
export async function recordOutcomeEvent(input: {
  userId: string;
  revivalId: string;
  outcome: OutcomeStatus;
  previousStatus?: string | null;
  predictedScore?: number | null;
  signals?: unknown;
  features?: Record<string, unknown>;
}): Promise<boolean> {
  if (!configured()) return false;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/outcome_events`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        user_id: input.userId,
        revival_id: input.revivalId,
        outcome: input.outcome,
        previous_status: input.previousStatus ?? null,
        predicted_score: input.predictedScore ?? null,
        signals: input.signals ?? {},
        features: input.features ?? {},
      }),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}
