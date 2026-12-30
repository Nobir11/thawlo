import { NextResponse } from "next/server";
import { verifyUser, recordTermsAcceptance } from "@/lib/entitlement";
import { TERMS_VERSION } from "@/lib/terms";
import { readJsonCapped } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Record that the signed-in user accepted the current Terms version. */
export async function POST(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = await readJsonCapped(req, 1024);
  if (!body || body.termsAccepted !== true || body.termsVersion !== TERMS_VERSION) {
    return NextResponse.json({ error: "Please accept the Terms to continue." }, { status: 400 });
  }
  const source = typeof body.source === "string" ? body.source.slice(0, 40) : "web";
  const ok = await recordTermsAcceptance(user, TERMS_VERSION, source);
  return NextResponse.json({ ok, termsVersion: TERMS_VERSION });
}
