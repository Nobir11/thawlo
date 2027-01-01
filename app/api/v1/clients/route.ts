import { NextResponse } from "next/server";
import { verifyApiKey, dispatchWebhook } from "@/lib/ecosystem";
import { listCrm, validateClient, createClient } from "@/lib/crm";
import { clientIp, rateLimit, readJsonCapped } from "@/lib/security";
import { getSettings, settingOn } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function auth(req: Request, write: boolean) {
  const settings = await getSettings();
  if (!settingOn(settings.apiOn) || !settingOn(settings.ecosystemOn)) {
    return { error: NextResponse.json({ error: "API is switched off." }, { status: 403 }) };
  }
  const key = await verifyApiKey(req);
  if (!key) return { error: NextResponse.json({ error: "Invalid or missing API key. Send Authorization: Bearer thawlo_…" }, { status: 401 }) };
  if (write && key.scopes !== "read_write") {
    return { error: NextResponse.json({ error: "This key is read-only. Create a read + write key in Thawlo Integrations." }, { status: 403 }) };
  }
  if (!rateLimit(`v1:${key.keyId}:${clientIp(req)}`, 120, 60_000)) {
    return { error: NextResponse.json({ error: "Rate limit: 120 requests a minute per key." }, { status: 429 }) };
  }
  return { key };
}

export async function GET(req: Request) {
  const { key, error } = await auth(req, false);
  if (error) return error;
  const crm = await listCrm(key!.userId);
  return NextResponse.json({
    clients: crm.clients.map((c: any) => ({
      id: c.id, name: c.name, company: c.company, email: c.email, stage: c.stage,
      segment: c.segment ?? "warm", dealValue: c.deal_value, nextStep: c.next_step ?? null,
      nextFollowupAt: c.next_followup_at, lastContactAt: c.last_contact_at,
      meetingBooked: Boolean(c.meeting_booked), paidAt: c.paid_at ?? null,
    })),
  });
}

export async function POST(req: Request) {
  const { key, error } = await auth(req, true);
  if (error) return error;
  const body = await readJsonCapped(req, 8192);
  if (!body) return NextResponse.json({ error: "Send JSON with at least a name." }, { status: 400 });
  const v = validateClient(body, false);
  if ("error" in v) return NextResponse.json({ error: v.error }, { status: 400 });
  const res = await createClient(key!.userId, v.row);
  if (!res.ok || !res.rows[0]) return NextResponse.json({ error: "Could not create the client." }, { status: 502 });
  dispatchWebhook(key!.userId, "client.created", { clientId: res.rows[0].id, name: res.rows[0].name, via: "api" }).catch(() => {});
  return NextResponse.json({ client: { id: res.rows[0].id, name: res.rows[0].name, stage: res.rows[0].stage } }, { status: 201 });
}
