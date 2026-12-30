/**
 * Personalized Thawlo invoice / receipt PDF, generated on demand so the
 * customer can download it any time from Billing. No dependencies: a small
 * hand-built PDF (one page, A4) in the Thawlo indigo/teal brand.
 * Facts come from the verified Gumroad sale row; Gumroad stays the
 * merchant of record and its own receipt email matches this sale number.
 */
export type InvoiceData = {
  invoiceNo: string;
  customerName: string;
  customerEmail: string;
  planLabel: string;
  planDetail: string;
  amount: string;
  status: string;
  date: string;
  saleId: string;
  provider: string;
  offerCode?: string | null;
  expiresAt?: string | null;
};

function esc(s: string): string {
  return s.replace(/[^\x20-\x7E]/g, "").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").slice(0, 90);
}

export function invoicePdf(d: InvoiceData): Buffer {
  const lines: string[] = [];
  const text = (x: number, y: number, size: number, font: string, color: string, s: string) =>
    lines.push(`BT ${color} /${font} ${size} Tf ${x} ${y} Td (${esc(s)}) Tj ET`);
  const INK = "0.07 0.09 0.15 rg", MUTED = "0.42 0.45 0.55 rg", WHITE = "1 1 1 rg",
    INDIGO = "0.31 0.27 0.90 rg", TEAL = "0.05 0.58 0.53 rg";
  // Header band (indigo -> teal blocks) + logo bubble mark
  lines.push("0.31 0.27 0.90 rg 0 742 420 100 re f");
  lines.push("0.05 0.58 0.53 rg 420 742 175 100 re f");
  lines.push("1 1 1 rg 48 770 44 44 re f"); // bubble
  lines.push("0.31 0.27 0.90 rg 58 776 24 6 re f 70 782 6 18 re f"); // reply arrow hint
  text(108, 792, 26, "F2", WHITE, "Thawlo");
  text(108, 772, 10, "F1", WHITE, "Bring silent clients back");
  text(430, 792, 20, "F2", WHITE, d.status === "active" ? "RECEIPT" : "INVOICE");
  text(430, 772, 10, "F1", WHITE, d.invoiceNo);
  // Billed to / details
  text(48, 700, 9, "F2", MUTED, "BILLED TO");
  text(48, 682, 15, "F2", INK, d.customerName || d.customerEmail);
  text(48, 664, 11, "F1", MUTED, d.customerEmail);
  text(360, 700, 9, "F2", MUTED, "DATE");
  text(360, 682, 12, "F1", INK, d.date);
  text(360, 664, 11, "F1", MUTED, `Status: ${d.status}`);
  // Table
  lines.push("0.93 0.94 0.98 rg 48 606 499 30 re f");
  text(64, 616, 10, "F2", MUTED, "DESCRIPTION");
  text(440, 616, 10, "F2", MUTED, "AMOUNT");
  text(64, 580, 14, "F2", INK, d.planLabel);
  text(64, 562, 11, "F1", MUTED, d.planDetail);
  text(440, 580, 14, "F2", INK, d.amount);
  if (d.offerCode) text(64, 542, 11, "F1", TEAL, `Offer code applied: ${d.offerCode}`);
  if (d.expiresAt) text(64, 524, 11, "F1", MUTED, `Access until: ${d.expiresAt}`);
  lines.push("0.88 0.89 0.94 RG 1 w 48 500 m 547 500 l S");
  text(360, 472, 12, "F2", INK, "Total paid");
  text(440, 472, 16, "F2", INDIGO, d.amount);
  // Sale facts
  text(48, 430, 9, "F2", MUTED, "PAYMENT DETAILS");
  text(48, 412, 11, "F1", INK, `Paid via ${d.provider} (merchant of record)`);
  text(48, 394, 11, "F1", MUTED, `Sale number: ${d.saleId}`);
  text(48, 376, 11, "F1", MUTED, "This receipt matches your Gumroad receipt email for the same sale.");
  text(48, 120, 10, "F1", MUTED, "Thawlo - thawlo.vercel.app");
  text(48, 104, 10, "F1", MUTED, "Questions about this payment? Reply from your account email.");
  text(48, 88, 10, "F1", MUTED, "7-day money-back with a real reason. See Terms on the site.");
  const stream = lines.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) pdf += `${String(o).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, "binary");
}

export function invoiceNumber(createdAt: string, saleId: string): string {
  const d = new Date(createdAt);
  const ymd = Number.isNaN(d.getTime()) ? "00000000"
    : `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  const tail = String(saleId || "").replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase() || "FREE";
  return `THW-${ymd}-${tail}`;
}
