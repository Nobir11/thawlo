import { NextResponse } from "next/server";
import { verifyUser, listRevivals, updateRevivalStatus } from "@/lib/entitlement";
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
  const ok = await updateRevivalStatus(user.id, id, status);
  return NextResponse.json({ ok }, { status: ok ? 200 : 500 });
}
