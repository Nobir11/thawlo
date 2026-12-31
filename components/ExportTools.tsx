"use client";

/**
 * Agency exports: CSV downloads (clients incl. notes, follow-ups, silent-client
 * checks), copy-for-Google-Sheets (TSV paste), and a print / save-as-PDF report.
 * Pure client-side: it only uses data the dashboard already loaded for this user.
 */

export type ExportClient = {
  id: string; name: string; company: string | null; email: string | null; phone: string | null;
  linkedin_url: string | null; social_url: string | null; stage: string;
  deal_value: number | string | null; notes: string | null;
  last_contact_at: string | null; next_followup_at: string | null;
  created_at: string; updated_at: string;
};
export type ExportFollowup = {
  id: string; client_id: string | null; title: string; message: string | null;
  due_at: string; status: string; channel: string;
  completed_at: string | null; created_at: string;
};
export type ExportRevival = {
  id: string; score: number; verdict: string; status: string; created_at: string;
  diagnosis?: { stallReason?: string; touches?: Array<{ day: string; channel?: string; message: string; why?: string }> };
};

type Cell = string | number | null | undefined;

/** Quote a CSV cell; neutralise spreadsheet formula injection (=, +, -, @, tab, CR). */
function csvCell(v: Cell): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
function toCsv(rows: Cell[][]): string {
  // BOM so Excel opens UTF-8 (Bangla names, emoji) correctly.
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const stamp = () => new Date().toISOString().slice(0, 10);
const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : "");

export default function ExportTools({
  clients, followups, revivals, ownerLabel,
}: {
  clients: ExportClient[]; followups: ExportFollowup[]; revivals: ExportRevival[];
  ownerLabel?: string;
}) {
  const clientName = new Map(clients.map((c) => [c.id, c.name]));

  const clientRows: Cell[][] = [
    ["name", "company", "email", "phone", "linkedin_url", "social_url", "stage",
     "deal_value_usd", "notes", "last_contact", "next_followup", "added", "updated"],
    ...clients.map((c) => [
      c.name, c.company, c.email, c.phone, c.linkedin_url, c.social_url, c.stage,
      c.deal_value, c.notes, day(c.last_contact_at), day(c.next_followup_at),
      day(c.created_at), day(c.updated_at),
    ]),
  ];
  const followupRows: Cell[][] = [
    ["client", "title", "message", "channel", "due", "status", "completed", "created"],
    ...followups.map((f) => [
      f.client_id ? clientName.get(f.client_id) ?? "" : "", f.title, f.message, f.channel,
      f.due_at, f.status, f.completed_at ?? "", f.created_at,
    ]),
  ];
  const revivalRows: Cell[][] = [
    ["checked", "thaw_score", "verdict", "status", "stall_reason", "message_1", "message_2", "message_3"],
    ...revivals.map((r) => {
      const t = r.diagnosis?.touches ?? [];
      return [day(r.created_at), r.score, r.verdict, r.status, r.diagnosis?.stallReason ?? "",
        t[0]?.message ?? "", t[1]?.message ?? "", t[2]?.message ?? ""];
    }),
  ];

  async function copyForSheets() {
    // TSV pastes straight into Google Sheets / Excel as columns.
    const tsv = clientRows
      .map((r) => r.map((c) => String(c ?? "").replace(/[\t\r\n]+/g, " ")).join("\t"))
      .join("\n");
    try {
      await navigator.clipboard.writeText(tsv);
      window.alert("Clients copied. Open your Google Sheet, click a cell, and paste (Ctrl+V).");
    } catch {
      window.alert("Copy was blocked by the browser. Download the clients CSV instead, then File > Import in Google Sheets.");
    }
  }

  const active = clients.filter((c) => c.stage !== "won" && c.stage !== "lost");
  const pipeline = active.reduce((s, c) => s + (Number(c.deal_value) || 0), 0);
  const won = clients.filter((c) => c.stage === "won");
  const wonValue = won.reduce((s, c) => s + (Number(c.deal_value) || 0), 0);
  const pending = followups.filter((f) => f.status === "pending")
    .sort((a, b) => +new Date(a.due_at) - +new Date(b.due_at));
  const money = (n: number) => "$" + n.toLocaleString(undefined, { maximumFractionDigits: n % 1 ? 2 : 0 });
  const fmt = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—";

  return (
    <div className="dash-card">
      {/* Print rules live here so globals.css (shared with the homepage result
          print view) stays untouched. Only the report prints. */}
      <style>{`
        .thawlo-print-report{display:none}
        @media print{
          body{background:#fff!important}
          body *{visibility:hidden}
          .thawlo-print-report,.thawlo-print-report *{visibility:visible}
          .thawlo-print-report{display:block;position:absolute;inset:0 auto auto 0;width:100%;
            padding:28px;color:#111;background:#fff;font-size:13px;line-height:1.5}
          .thawlo-print-report h1{font-size:24px;margin:0 0 2px}
          .thawlo-print-report h2{font-size:16px;margin:22px 0 8px}
          .thawlo-print-report .rep-sub{color:#555;margin:0 0 6px}
          .thawlo-print-report .rep-stats{display:flex;gap:24px;flex-wrap:wrap;margin:14px 0;
            border-top:2px solid #ff5c1c;border-bottom:1px solid #ddd;padding:10px 0}
          .thawlo-print-report .rep-stats b{font-size:18px;display:block}
          .thawlo-print-report table{width:100%;border-collapse:collapse}
          .thawlo-print-report th{text-align:left;color:#555;font-weight:600;padding:6px 8px;border-bottom:1px solid #ccc}
          .thawlo-print-report td{padding:6px 8px;border-bottom:1px solid #eee;vertical-align:top}
          .thawlo-print-report tr{break-inside:avoid}
          .thawlo-print-report .rep-notes{color:#444;white-space:pre-wrap}
          .thawlo-print-report .rep-foot{color:#777;margin-top:24px;font-size:11px}
        }
      `}</style>

      <span className="mono">Export your data</span>
      {clients.length===0&&followups.length===0&&revivals.length===0&&(<div className="blank-wrap"><div className="blank-head"><span>File</span><span>Status</span><span>Activity</span><span>Outcome</span></div>{[0,1,2,3].map(i=>(<div key={i} className="blank-row" aria-hidden="true"><span/><span/><span/><span/></div>))}<div className="ct-empty"><b>No exports yet</b><small>Add a client or run a check. Your downloads will be ready here, with real counts.</small></div></div>)}
      <p>
        Your list is yours. Download it any time — clients (with your notes),
        follow-ups, and silent-client checks. CSV opens in Excel and Google Sheets
        (File → Import). The report button opens print, where you can save a clean PDF.
      </p>
      <div className="crm-actions">
        <button type="button" className="btn btn-ghost btn-sm"
          onClick={() => download(`thawlo-clients-${stamp()}.csv`, toCsv(clientRows), "text/csv;charset=utf-8")}>
          Clients CSV ({clients.length})
        </button>
        <button type="button" className="btn btn-ghost btn-sm"
          onClick={() => download(`thawlo-followups-${stamp()}.csv`, toCsv(followupRows), "text/csv;charset=utf-8")}>
          Follow-ups CSV ({followups.length})
        </button>
        <button type="button" className="btn btn-ghost btn-sm"
          onClick={() => download(`thawlo-silent-clients-${stamp()}.csv`, toCsv(revivalRows), "text/csv;charset=utf-8")}>
          Silent clients CSV ({revivals.length})
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={copyForSheets} disabled={clients.length === 0}>
          Copy clients for Google Sheets
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
          Print / save PDF report
        </button>
      </div>

      {/* Print-only report */}
      <div className="thawlo-print-report" aria-hidden="true">
        <h1>Thawlo client report</h1>
        <p className="rep-sub">{ownerLabel ? `${ownerLabel} · ` : ""}{fmt(new Date().toISOString())}</p>
        <div className="rep-stats">
          <span><b>{clients.length}</b>clients</span>
          <span><b>{active.length}</b>active</span>
          <span><b>{pipeline > 0 ? money(pipeline) : "—"}</b>pipeline</span>
          <span><b>{won.length}{wonValue > 0 ? ` · ${money(wonValue)}` : ""}</b>won</span>
          <span><b>{pending.length}</b>follow-ups pending</span>
          <span><b>{revivals.length}</b>silent clients checked</span>
        </div>

        <h2>Clients</h2>
        {clients.length === 0 ? <p>No clients yet.</p> : (
          <table>
            <thead><tr><th>Name</th><th>Stage</th><th>Deal</th><th>Last contact</th><th>Next follow-up</th><th>Notes</th></tr></thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id}>
                  <td><b>{c.name}</b>{c.company ? ` · ${c.company}` : ""}{c.email ? <><br />{c.email}</> : null}</td>
                  <td>{c.stage}</td>
                  <td>{c.deal_value ? money(Number(c.deal_value)) : "—"}</td>
                  <td>{fmt(c.last_contact_at)}</td>
                  <td>{fmt(c.next_followup_at)}</td>
                  <td className="rep-notes">{c.notes ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2>Pending follow-ups</h2>
        {pending.length === 0 ? <p>Nothing pending.</p> : (
          <table>
            <thead><tr><th>Due</th><th>Client</th><th>Task</th><th>Channel</th></tr></thead>
            <tbody>
              {pending.map((f) => (
                <tr key={f.id}>
                  <td>{fmt(f.due_at)}</td>
                  <td>{f.client_id ? clientName.get(f.client_id) ?? "" : "—"}</td>
                  <td>{f.title}</td>
                  <td>{f.channel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2>Silent clients checked</h2>
        {revivals.length === 0 ? <p>No checks yet.</p> : (
          <table>
            <thead><tr><th>Date</th><th>Score</th><th>Verdict</th><th>Status</th></tr></thead>
            <tbody>
              {revivals.map((r) => (
                <tr key={r.id}><td>{fmt(r.created_at)}</td><td>{r.score}</td><td>{r.verdict}</td><td>{r.status}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="rep-foot">Generated by Thawlo · thawlo.vercel.app · You send every message yourself.</p>
      </div>
    </div>
  );
}
