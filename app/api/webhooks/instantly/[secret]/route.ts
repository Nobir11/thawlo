import { NextResponse } from "next/server";
import { sb, dispatchWebhook } from "@/lib/ecosystem";
import { updateClient, stopClientSequence } from "@/lib/crm";
import { readJsonCapped } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Instantly webhook receiver (Hypergrowth+). The URL carries a per-user
 * secret; unknown secrets get a plain 404. Reply events mark the matching
 * Thawlo client replied and stop its follow-ups.
 */
export async function POST(req: Request, ctx: { params: Promise<{ secret: string }> }) {
  const { secret } = await ctx.params;
  if (!secret || secret.length < 16 || secret.length > 80) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const conn = await sb(`instantly_connections?webhook_secret=eq.${encodeURIComponent(secret)}&select=user_id&limit=1`);
  if (!conn.ok || !conn.rows[0]) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const userId = conn.rows[0].user_id as string;
  const body = await readJsonCapped(req, 32768);
  if (!body) return NextResponse.json({ ok: true, note: "Ignored unreadable body." });
  const event = String((body as any).event_type || (body as any).event || "").toLowerCase();
  const email = String((body as any).lead_email || (body as any).email || (body as any).lead?.email || "").toLowerCase();
  if (/reply|interested|meeting/.test(event) && email) {
    const clients = await sb(`clients?user_id=eq.${userId}&email=eq.${encodeURIComponent(email)}&select=id,name&limit=1`);
    const client = clients.rows[0];
    if (client) {
      await updateClient(userId, client.id, { stage: "replied" });
      await stopClientSequence(userId, client.id);
      dispatchWebhook(userId, "client.replied", { clientId: client.id, name: client.name, via: "instantly-webhook" }).catch(() => {});
      return NextResponse.json({ ok: true, matched: true });
    }
    return NextResponse.json({ ok: true, matched: false });
  }
  return NextResponse.json({ ok: true, ignored: event || "unknown" });
}
