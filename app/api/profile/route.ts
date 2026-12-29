import { NextResponse } from "next/server";
import { verifyUser, getVoiceProfile, saveVoiceProfile } from "@/lib/entitlement";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  return NextResponse.json({ profile: await getVoiceProfile(user.id) });
}
export async function POST(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const profile = {
    displayName: clean(body.displayName, 80),
    offer: clean(body.offer, 500),
    voice: clean(body.voice, 2000),
    niche: clean(body.niche, 120),
  };
  const ok = await saveVoiceProfile(user.id, user.email, profile);
  return NextResponse.json({ ok, profile }, { status: ok ? 200 : 500 });
}
