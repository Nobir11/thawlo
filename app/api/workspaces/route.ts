import { NextResponse } from "next/server";
import { verifyUser } from "@/lib/entitlement";
import { clientIp, rateLimit, readJsonCapped } from "@/lib/security";
import { getWorkspaces, mutateWorkspaces } from "@/lib/workspaces";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (!rateLimit(`ws:r:${user.id}:${clientIp(req)}`, 120, 60_000)) return NextResponse.json({ error: "Too many tries." }, { status: 429 });
  return NextResponse.json(await getWorkspaces(user.id, user.email));
}
export async function POST(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (!rateLimit(`ws:w:${user.id}:${clientIp(req)}`, 60, 60_000)) return NextResponse.json({ error: "Too many tries." }, { status: 429 });
  const body = await readJsonCapped(req, 4096);
  if (!body) return NextResponse.json({ error: "Not readable." }, { status: 400 });
  const r = await mutateWorkspaces(user.id, user.email, body);
  return r.error ? NextResponse.json({ error: r.error }, { status: 400 }) : NextResponse.json(r.state);
}
