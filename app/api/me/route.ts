import { NextResponse } from "next/server";
import { verifyUser, getEntitlement, monthlyUsage } from "@/lib/entitlement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ent = await getEntitlement(req);
  const usage = await monthlyUsage(user.id);
  return NextResponse.json({
    user: { id: user.id, email: user.email },
    entitlement: ent ? { plan: ent.plan, runsPerMonth: ent.runsPerMonth } : null,
    usageThisMonth: usage,
  });
}
