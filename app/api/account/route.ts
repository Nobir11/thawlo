import { NextResponse } from "next/server";
import { verifyUser, saveRefundRequest, deleteUserData, usageCounts, getEntitlement, billingHistory } from "@/lib/entitlement";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const REASONS = ["did-not-work-for-me", "bought-by-mistake", "too-expensive", "missing-feature", "other"];
export async function POST(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  if (action === "refund-request") {
    const reason = REASONS.includes(body.reason) ? body.reason : "";
    const detail = String(body.detail || "").trim().slice(0, 1000);
    if (!reason || detail.length < 10)
      return NextResponse.json({ error: "Pick a reason and tell us a little more (10+ characters). A real reason helps us say yes fast." }, { status: 400 });
    const [ent, usage, billing] = await Promise.all([getEntitlement(req), usageCounts(user.id), billingHistory(user.id, user.email)]);
    const paid = billing.find((b) => b.plan !== "trial" && b.status === "active");
    if (!paid) return NextResponse.json({ error: "No active paid plan found on this account. If you paid with another email, write to nobir.contact@gmail.com from that email." }, { status: 400 });
    const days = Math.floor((Date.now() - new Date(paid.createdAt).getTime()) / 864e5);
    const note = `Plan: ${paid.plan}, paid ${paid.createdAt} (${days} days ago), checks used total: ${usage.total}, sale: ${paid.saleId}`;
    const ok = await saveRefundRequest(user.email, reason, `${detail}\n---\n${note}`);
    if (!ok) return NextResponse.json({ error: "Could not save your request. Email nobir.contact@gmail.com instead." }, { status: 500 });
    return NextResponse.json({ ok: true, message: "Request received. We reply within 2 business days. If approved, Gumroad sends the money back to your card." });
  }
  if (action === "delete-data") {
    if (body.confirm !== "DELETE") return NextResponse.json({ error: "Type DELETE to confirm." }, { status: 400 });
    const ok = await deleteUserData(user.id);
    return NextResponse.json({ ok, message: ok ? "Your saved clients, follow-ups, checks and Google link are deleted. Your plan and login stay." : "Some data could not be deleted. Email nobir.contact@gmail.com and we finish it by hand." });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
