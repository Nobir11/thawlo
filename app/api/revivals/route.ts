import { NextResponse } from "next/server";
import { verifyUser, listRevivals, updateRevivalStatus } from "@/lib/entitlement";
import {
  fetchRevivalContext,
  recordOutcomeEvent,
  type OutcomeStatus,
} from "@/lib/outcome-learning";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const STATUSES = ["draft", "sent", "replied", "closed"];
export async function GET(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  return NextResponse.json({ revivals: await listRevivals(user.id) });
}
export async function PATCH(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  let body: { id?: unknown; status?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const id = typeof body.id === "string" ? body.id : "";
  const status = typeof body.status === "string" ? body.status : "";
  if (!/^[0-9a-f-]{36}$/i.test(id) || !STATUSES.includes(status)) {
    return NextResponse.json({ error: "Invalid revival or status." }, { status: 400 });
  }
  // Read the old status first so a real change (sent -> replied/closed)
  // becomes one trainable outcome row, and re-tapping the same status
  // does not double-count. Recording is best-effort: before the optional
  // outcome_events migration it silently no-ops and revivals.status
  // remains the record the calibration reads.
  const before = await fetchRevivalContext(user.id, id);
  const ok = await updateRevivalStatus(user.id, id, status);
  let outcomeRecorded = false;
  if (ok && before && before.status !== status) {
    outcomeRecorded = await recordOutcomeEvent({
      userId: user.id,
      revivalId: id,
      outcome: status as OutcomeStatus,
      previousStatus: before.status,
      predictedScore: before.score,
      signals: before.signals,
    });
  }
  return NextResponse.json({ ok, outcomeRecorded }, { status: ok ? 200 : 500 });
}
