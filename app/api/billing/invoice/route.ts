import { NextResponse } from "next/server";
import { verifyUser, billingHistory, getVoiceProfile } from "@/lib/entitlement";
import { invoicePdf } from "@/lib/invoice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Personalized invoice/receipt PDF for one of the signed-in user's own
 * billing rows. Downloadable any time from Billing; facts match the
 * verified Gumroad sale (Gumroad is merchant of record).
 */
export async function GET(req: Request) {
  const user = await verifyUser(req);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const sale = new URL(req.url).searchParams.get("sale") || "";
  const rows = await billingHistory(user.id, user.email);
  const row = rows.find((b) => b.saleId === sale) || rows[0];
  if (!row) return NextResponse.json({ error: "No billing record yet." }, { status: 404 });
  const profile = await getVoiceProfile(user.id).catch(() => ({} as Record<string, string>));
  const name = (profile.displayName || "").trim() || user.email.split("@")[0];
  const planLabel = row.plan === "founding" ? "Thawlo Founding (product lifetime)"
    : row.plan === "monthly" ? "Thawlo Monthly" : "Thawlo 7-day free trial";
  const planDetail = row.plan === "founding" ? "100 credits a month, max 10 a day. Paid once."
    : row.plan === "monthly" ? "50 credits a month, max 5 a day. Renews monthly."
    : "5 credits. No card charged.";
  const pdf = invoicePdf({
    invoiceNo: row.invoiceNo,
    customerName: name,
    customerEmail: user.email,
    planLabel, planDetail,
    amount: row.amount || "$0.00",
    status: row.cancelledAt && row.status === "active" ? "active (cancelled, ends at period end)" : row.status,
    date: new Date(row.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    saleId: row.saleId,
    provider: row.provider === "gumroad" ? "Gumroad" : row.provider,
    offerCode: row.offerCode,
    expiresAt: row.expiresAt ? new Date(row.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : null,
  });
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="thawlo-invoice-${row.invoiceNo}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
