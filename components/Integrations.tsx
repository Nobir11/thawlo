"use client";
import { useEffect, useState } from "react";
import { loadSession } from "@/lib/auth-client";

/**
 * Agency tools area: quick links to Google workspace + the user's own saved
 * Sheet / Doc links. Saved links live in localStorage on this device only —
 * honest scope: no Google account connection, nothing is synced or shared.
 * To fill a Sheet, use Export above (CSV import or copy-paste).
 */

const KEY = "thawlo-integrations-v1";

type Links = { sheetUrl: string; docUrl: string; driveUrl: string };

const TOOLS = [
  { label: "Google Sheets", href: "https://sheets.google.com", hint: "Your client tracker" },
  { label: "Google Docs", href: "https://docs.google.com", hint: "Proposals & notes" },
  { label: "Google Drive", href: "https://drive.google.com", hint: "Files & assets" },
  { label: "Google Calendar", href: "https://calendar.google.com", hint: "Calls & reminders" },
];

/** Accept a pasted link with or without https:// ; only http(s) is kept. */
function cleanLink(v: string): string | null {
  const s = v.trim();
  if (!s) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.toString();
  } catch { return null; }
}

export default function Integrations() {
  const [links, setLinks] = useState<Links>({ sheetUrl: "", docUrl: "", driveUrl: "" });
  const [saved, setSaved] = useState<Links>({ sheetUrl: "", docUrl: "", driveUrl: "" });
  const [msg, setMsg] = useState("");
  const [gConnected, setGConnected] = useState(false);
  const [gEmail, setGEmail] = useState("");
  const authH = () => ({ Authorization: `Bearer ${loadSession()?.access_token || ""}`, "Content-Type": "application/json" });
  useEffect(() => { fetch("/api/google/export", { headers: authH() }).then(r=>r.json()).then(d=>{setGConnected(Boolean(d.connected));setGEmail(d.email||"")}).catch(()=>{}); }, []);
  async function connectGoogle(){ const r=await fetch("/api/google/connect",{headers:authH()}); const d=await r.json(); if(d.url) window.location.href=d.url; else setMsg(d.error||"Google setup pending."); }
  async function exportGoogle(target:string){ setMsg("Sending to Google…"); const r=await fetch("/api/google/export",{method:"POST",headers:authH(),body:JSON.stringify({target})}); const d=await r.json(); if(d.url){window.open(d.url,"_blank");setMsg("Done. Opened in Google.");} else setMsg(d.error||"Export failed."); }
  async function downloadReport(format:string){ const r=await fetch(`/api/export/report?format=${format}`,{headers:authH()}); if(!r.ok){setMsg("Report failed.");return;} const b=await r.blob(); const a=document.createElement("a"); a.href=URL.createObjectURL(b); a.download=`thawlo-report.${format==="doc"?"doc":"pdf"}`; a.click(); }

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Links>;
        const next = {
          sheetUrl: parsed.sheetUrl ?? "", docUrl: parsed.docUrl ?? "", driveUrl: parsed.driveUrl ?? "",
        };
        setLinks(next); setSaved(next);
      }
    } catch { /* private mode / storage off: links just won't persist */ }
  }, []);

  function save() {
    const sheetUrl = cleanLink(links.sheetUrl);
    const docUrl = cleanLink(links.docUrl);
    const driveUrl = cleanLink(links.driveUrl);
    if (sheetUrl === null || docUrl === null || driveUrl === null) {
      setMsg("One of those links looks wrong. Paste the full link from your browser address bar.");
      return;
    }
    const next = { sheetUrl, docUrl, driveUrl };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* see above */ }
    setLinks(next); setSaved(next);
    setMsg("Saved on this device. Open them any time from here.");
  }

  const fields: Array<{ key: keyof Links; label: string; placeholder: string }> = [
    { key: "sheetUrl", label: "My Google Sheet (client tracker)", placeholder: "docs.google.com/spreadsheets/d/…" },
    { key: "docUrl", label: "My Google Doc (proposals / notes)", placeholder: "docs.google.com/document/d/…" },
    { key: "driveUrl", label: "My Drive folder", placeholder: "drive.google.com/drive/folders/…" },
  ];

  return (
    <div className="dash-card">
      <span className="mono">Your agency tools</span>
      {!gConnected&&!saved.sheetUrl&&!saved.docUrl&&!saved.driveUrl&&(<div className="blank-wrap"><div className="blank-head"><span>Tool</span><span>Status</span><span>Activity</span><span>Outcome</span></div>{[0,1,2,3].map(i=>(<div key={i} className="blank-row" aria-hidden="true"><span/><span/><span/><span/></div>))}<div className="ct-empty"><b>No tools connected yet</b><small>Connect Google or save your links below. Nothing is shared until you choose.</small></div></div>)}
      <p>
        Keep your Google workspace one click away. Paste your own Sheet, Doc, or
        Drive folder links below and they stay saved here on this device.
      </p>
      <div className="crm-actions">
        {TOOLS.map((t) => (
          <a key={t.label} className="btn btn-ghost btn-sm" href={t.href} target="_blank" rel="noreferrer"
            title={t.hint}>{t.label} ↗</a>
        ))}
      </div>

      <div className="crm-form" style={{ marginTop: 18 }}>
        {fields.map((f) => (
          <label key={f.key} className="wide">{f.label}
            <input value={links[f.key]} maxLength={500} placeholder={f.placeholder} inputMode="url"
              onChange={(e) => setLinks({ ...links, [f.key]: e.target.value })} />
          </label>
        ))}
      </div>
      <div className="crm-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={save}>Save my links</button>
        {saved.sheetUrl && <a className="btn btn-ghost btn-sm" href={saved.sheetUrl} target="_blank" rel="noreferrer">Open my Sheet ↗</a>}
        {saved.docUrl && <a className="btn btn-ghost btn-sm" href={saved.docUrl} target="_blank" rel="noreferrer">Open my Doc ↗</a>}
        {saved.driveUrl && <a className="btn btn-ghost btn-sm" href={saved.driveUrl} target="_blank" rel="noreferrer">Open my folder ↗</a>}
      </div>
      {msg && <p className="microcopy" role="status">{msg}</p>}
      <p className="microcopy">
        Connect Google once, then send clients to a formatted Sheet, your report to
        a Doc, or the premium PDF to Drive. Thawlo only touches files it creates
        for you (drive.file scope). Your saved links below stay in this browser.
      </p>
      <div className="crm-actions">
        {!gConnected && <button type="button" className="btn btn-primary btn-sm" onClick={connectGoogle}>Connect Google</button>}
        {gConnected && <span className="microcopy">Google connected{gEmail ? ` · ${gEmail}` : ""}</span>}
        <button type="button" className="btn btn-ghost btn-sm" onClick={()=>exportGoogle("sheet")} disabled={!gConnected}>Clients to Google Sheet</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={()=>exportGoogle("doc")} disabled={!gConnected}>Report to Google Doc</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={()=>exportGoogle("drive")} disabled={!gConnected}>PDF to Drive</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={()=>downloadReport("pdf")}>Download premium PDF</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={()=>downloadReport("doc")}>Download Word doc</button>
      </div>
    </div>
  );
}
