import { NextResponse } from "next/server";
import { verifyUser } from "@/lib/entitlement";
import { clientIp, rateLimit, readJsonCapped } from "@/lib/security";
import {
  listCrm, createClient, updateClient, deleteClient,
  validateClient, isUuid, MAX_CLIENTS, stopClientSequence,
} from "@/lib/crm";
import { dispatchWebhook } from "@/lib/ecosystem";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SETUP_MSG =
  "Your client list is not switched on yet. Run supabase/migrations/20261230000006_crm.sql in Supabase, then refresh.";

async function owner(req: Request, write: boolean) {
  const user = await verifyUser(req);
  if (!user) return { error: NextResponse.json({ error: "Not signed in." }, { status: 401 }) };
  const limit = write ? 60 : 120;
  if (!rateLimit(`crm:${write ? "w" : "r"}:${user.id}:${clientIp(req)}`, limit, 60_000)) {
    return { error: NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 }) };
  }
  return { user };
}

/** Clients + follow-ups in one call, so the dashboard loads in one trip.
 *  Before the CRM migration runs: empty lists + setupNeeded, never a crash. */
export async function GET(req: Request) {
  const { user, error } = await owner(req, false);
  if (error) return error;
  const crm = await listCrm(user!.id);
  return NextResponse.json({
    clients: crm.clients,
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
  const v = validateClient(body, false);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const res = await createClient(user!.id, v.row);
  if (res.setupNeeded) return NextResponse.json({ error: SETUP_MSG, setupNeeded: true }, { status: 503 });
  if (res.capped) {
    return NextResponse.json(
      { error: `Your list is full at ${MAX_CLIENTS} clients. Delete old lost clients to add more.` },
      { status: 400 },
    );
  }
  if (!res.ok || !res.rows[0]) return NextResponse.json({ error: "Could not save the client. Try again." }, { status: 502 });
  dispatchWebhook(user!.id, "client.created", { clientId: res.rows[0].id, name: res.rows[0].name, stage: res.rows[0].stage }).catch(() => {});
  return NextResponse.json({ client: res.rows[0] }, { status: 201 });
}

export async function PATCH(req: Request) {
  const { user, error } = await owner(req, true);
  if (error) return error;
  const body = await readJsonCapped(req, 8192);
  if (!body || !isUuid(body.id)) return NextResponse.json({ error: "That client does not exist." }, { status: 400 });
  const v = validateClient(body, true);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const res = await updateClient(user!.id, body.id, v.row);
  if (res.setupNeeded) return NextResponse.json({ error: SETUP_MSG, setupNeeded: true }, { status: 503 });
  if (!res.ok) return NextResponse.json({ error: "Could not save. Try again." }, { status: 502 });
  if (!res.rows[0]) return NextResponse.json({ error: "That client does not exist." }, { status: 404 });
  const stage = (v.row as any).stage as string | undefined;
  if (stage === "replied" || stage === "won" || stage === "lost") {
    await stopClientSequence(user!.id, body.id as string);
    dispatchWebhook(user!.id, `client.${stage}`, { clientId: body.id, name: res.rows[0].name, stage }).catch(() => {});
  }
  return NextResponse.json({ client: res.rows[0] });
}

export async function DELETE(req: Request) {
  const { user, error } = await owner(req, true);
  if (error) return error;
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!isUuid(id)) return NextResponse.json({ error: "That client does not exist." }, { status: 400 });
  const res = await deleteClient(user!.id, id);
  if (res.setupNeeded) return NextResponse.json({ error: SETUP_MSG, setupNeeded: true }, { status: 503 });
  if (!res.ok) return NextResponse.json({ error: "Could not delete. Try again." }, { status: 502 });
  if (!res.rows[0]) return NextResponse.json({ error: "That client does not exist." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
