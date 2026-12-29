import { NextResponse } from "next/server";
import { verifyUser, getEntitlement, quotaFor, planLabel, usageCounts, nextUtcMidnight, nextMonthStart } from "@/lib/entitlement";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ent = await getEntitlement(req);
  const usage = await usageCounts(user.id);
  const quota = ent ? quotaFor(ent) : { daily: 3, period: 3, periodLabel: "free runs per day" };
  const periodUsed = ent && (ent.plan === "trial" || ent.expiresAt) ? usage.total : usage.month;
  return NextResponse.json({
    user: { id: user.id, email: user.email },
    entitlement: ent ? { plan: ent.plan, label: planLabel(ent), runsPerMonth: ent.runsPerMonth, expiresAt: ent.expiresAt } : null,
    planLabel: planLabel(ent),
    quota: {
      daily: quota.daily, period: quota.period, periodLabel: quota.periodLabel,
      usedToday: usage.today, usedPeriod: periodUsed,
      remainingToday: Math.max(0, quota.daily - usage.today),
      remainingPeriod: Math.max(0, quota.period - periodUsed),
      dailyResetAt: nextUtcMidnight(), periodResetAt: ent?.expiresAt ?? nextMonthStart(),
    },
    usageThisMonth: usage.month,
  });
}
