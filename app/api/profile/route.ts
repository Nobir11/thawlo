import { NextResponse } from "next/server";
import { verifyUser, getVoiceProfile, saveVoiceProfile } from "@/lib/entitlement";
import { clientIp, rateLimit, readJsonCapped } from "@/lib/security";
import { cleanUrl } from "@/lib/crm";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (!rateLimit(`profile:r:${user.id}:${clientIp(req)}`, 120, 60_000)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  return NextResponse.json({ profile: await getVoiceProfile(user.id) });
}
export async function POST(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (!rateLimit(`profile:w:${user.id}:${clientIp(req)}`, 30, 60_000)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  const body = await readJsonCapped(req, 8192);
  if (!body) return NextResponse.json({ error: "That was too long or not readable." }, { status: 400 });
  const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  // Social links: http(s) only, bare domains get https:// (pasted links work).
  const link = (v: unknown): string | undefined => {
    const url = cleanUrl(v);
    return url === undefined ? undefined : url ?? "";
  };
  const linkedinUrl = link(body.linkedinUrl);
  const website = link(body.website);
  const instagramUrl = link(body.instagramUrl);
  const xUrl = link(body.xUrl);
  const bookingUrl = link(body.bookingUrl);
  const paymentUrl = link(body.paymentUrl);
  if ([linkedinUrl, website, instagramUrl, xUrl, bookingUrl, paymentUrl].some((u) => u === undefined)) {
    return NextResponse.json({ error: "One of those links looks wrong. Paste a full web link." }, { status: 400 });
  }
  const profile = {
    displayName: clean(body.displayName, 80),
    offer: clean(body.offer, 500),
    voice: clean(body.voice, 2000),
    niche: clean(body.niche, 120),
    linkedinUrl: linkedinUrl as string,
    website: website as string,
    instagramUrl: instagramUrl as string,
    xUrl: xUrl as string,
    headline: clean(body.headline, 160),
    goal: clean(body.goal, 300),
    timezone: clean(body.timezone, 64),
    notifications: body.notifications === "off" ? "off" : "on",
    bookingUrl: bookingUrl as string,
    paymentUrl: paymentUrl as string,
  };
  const ok = await saveVoiceProfile(user.id, user.email, profile);
  return NextResponse.json({ ok, profile }, { status: ok ? 200 : 500 });
}
