import { NextResponse } from "next/server";
import { verifyUser } from "@/lib/entitlement";
import { clientIp, rateLimit, readJsonCapped } from "@/lib/security";
import {
  listCrm, createFollowup, updateFollowup, deleteFollowup, clientOwnedBy,
  validateFollowup, isUuid, MAX_FOLLOWUPS,
} from "@/lib/crm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SETUP_MSG =
  "Follow-ups are not switched on yet. Run supabase/migrations/20261230000006_crm.sql in Supabase, then refresh.";

async function owner(req: Request, write: boolean) {
  const user = await verifyUser(req);
  if (!user) return { error: NextResponse.json({ error: "Not signed in." }, { status: 401 }) };
  const limit = write ? 60 : 120;
  if (!rateLimit(`crm:${write ? "w" : "r"}:${user.id}:${clientIp(req)}`, limit, 60_000)) {
    return { error: NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 }) };
  }
  return { user };
}

export async function GET(req: Request) {
  const { user, error } = await owner(req, false);
  if (error) return error;
  const crm = await listCrm(user!.id);
  return NextResponse.json({
    followups: crm.followups,
    setupNeeded: crm.setupNeeded,
    ...(crm.setupNeeded ? { notice: SETUP_MSG } : {}),
  });
}

export async function POST(req: Request) {
  const { user, error } = await owner(req, true);
  if (error) return error;
  const body = await readJsonCapped(req, 8192);
  if (!body) return NextResponse.json({ error: "That was too long or not readable." }, { status: 400 });
  const v = validateFollowup(body, false);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  // A follow-up may only point at a client this user owns.
  if (typeof v.row.client_id === "string" && !(await clientOwnedBy(user!.id, v.row.client_id))) {
    return NextResponse.json({ error: "That client does not exist." }, { status: 404 });
  }
  const res = await createFollowup(user!.id, v.row);
  if (res.setupNeeded) return NextResponse.json({ error: SETUP_MSG, setupNeeded: true }, { status: 503 });
  if (res.capped) {
    return NextResponse.json(
      { error: `Your list is full at ${MAX_FOLLOWUPS} follow-ups. Delete old ones to add more.` },
      { status: 400 },
    );
  }
  if (!res.ok || !res.rows[0]) return NextResponse.json({ error: "Could not save the follow-up. Try again." }, { status: 502 });
  return NextResponse.json({ followup: res.rows[0] }, { status: 201 });
}

export async function PATCH(req: Request) {
  const { user, error } = await owner(req, true);
  if (error) return error;
  const body = await readJsonCapped(req, 8192);
  if (!body || !isUuid(body.id)) return NextResponse.json({ error: "That follow-up does not exist." }, { status: 400 });
  const v = validateFollowup(body, true);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  if (typeof v.row.client_id === "string" && !(await clientOwnedBy(user!.id, v.row.client_id))) {
    return NextResponse.json({ error: "That client does not exist." }, { status: 404 });
  }
  const res = await updateFollowup(user!.id, body.id, v.row);
  if (res.setupNeeded) return NextResponse.json({ error: SETUP_MSG, setupNeeded: true }, { status: 503 });
  if (!res.ok) return NextResponse.json({ error: "Could not save. Try again." }, { status: 502 });
  if (!res.rows[0]) return NextResponse.json({ error: "That follow-up does not exist." }, { status: 404 });
  return NextResponse.json({ followup: res.rows[0] });
}

export async function DELETE(req: Request) {
  const { user, error } = await owner(req, true);
  if (error) return error;
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!isUuid(id)) return NextResponse.json({ error: "That follow-up does not exist." }, { status: 400 });
  const res = await deleteFollowup(user!.id, id);
  if (res.setupNeeded) return NextResponse.json({ error: SETUP_MSG, setupNeeded: true }, { status: 503 });
  if (!res.ok) return NextResponse.json({ error: "Could not delete. Try again." }, { status: 502 });
  if (!res.rows[0]) return NextResponse.json({ error: "That follow-up does not exist." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
