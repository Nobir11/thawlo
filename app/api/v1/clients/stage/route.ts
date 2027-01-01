import { NextResponse } from "next/server";
import { verifyApiKey, dispatchWebhook } from "@/lib/ecosystem";
import { updateClient, stopClientSequence, isUuid, CLIENT_STAGES } from "@/lib/crm";
import { clientIp, rateLimit, readJsonCapped } from "@/lib/security";
import { getSettings, settingOn } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const settings = await getSettings();
  if (!settingOn(settings.apiOn) || !settingOn(settings.ecosystemOn)) {
    return NextResponse.json({ error: "API is switched off." }, { status: 403 });
  }
  const key = await verifyApiKey(req);
  if (!key) return NextResponse.json({ error: "Invalid or missing API key." }, { status: 401 });
  if (key.scopes !== "read_write") {
    return NextResponse.json({ error: "This key is read-only." }, { status: 403 });
  }
  if (!rateLimit(`v1:${key.keyId}:${clientIp(req)}`, 120, 60_000)) {
    return NextResponse.json({ error: "Rate limit: 120 requests a minute per key." }, { status: 429 });
  }
  const body = await readJsonCapped(req, 4096);
  if (!body || !isUuid(body.id) || !(CLIENT_STAGES as readonly string[]).includes(String(body.stage))) {
    return NextResponse.json({ error: "Send { id, stage } with stage silent, following, replied, won, or lost." }, { status: 400 });
  }
  const res = await updateClient(key.userId, body.id as string, { stage: body.stage });
  if (!res.ok || !res.rows[0]) return NextResponse.json({ error: "That client does not exist." }, { status: 404 });
  if (["replied", "won", "lost"].includes(String(body.stage))) {
    await stopClientSequence(key.userId, body.id as string);
    dispatchWebhook(key.userId, `client.${body.stage}`, { clientId: body.id, via: "api" }).catch(() => {});
  }
  return NextResponse.json({ ok: true, id: body.id, stage: body.stage });
}
