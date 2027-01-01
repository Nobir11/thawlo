import { NextResponse } from "next/server";
import { verifyApiKey } from "@/lib/ecosystem";
import { listCrm } from "@/lib/crm";
import { clientIp, rateLimit } from "@/lib/security";
import { getSettings, settingOn } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const settings = await getSettings();
  if (!settingOn(settings.apiOn) || !settingOn(settings.ecosystemOn)) {
    return NextResponse.json({ error: "API is switched off." }, { status: 403 });
  }
  const key = await verifyApiKey(req);
  if (!key) return NextResponse.json({ error: "Invalid or missing API key." }, { status: 401 });
  if (!rateLimit(`v1:${key.keyId}:${clientIp(req)}`, 120, 60_000)) {
    return NextResponse.json({ error: "Rate limit: 120 requests a minute per key." }, { status: 429 });
  }
  const crm = await listCrm(key.userId);
  const endToday = new Date(); endToday.setHours(23, 59, 59, 999);
  const byId = new Map(crm.clients.map((c: any) => [c.id, c]));
  const due = crm.followups
    .filter((f: any) => f.status === "pending" && new Date(f.due_at) <= endToday)
    .map((f: any) => ({
      id: f.id, title: f.title, message: f.message, channel: f.channel, dueAt: f.due_at,
      client: f.client_id && byId.get(f.client_id)
        ? { id: f.client_id, name: byId.get(f.client_id).name, email: byId.get(f.client_id).email }
        : null,
    }));
  return NextResponse.json({ due, count: due.length });
}
