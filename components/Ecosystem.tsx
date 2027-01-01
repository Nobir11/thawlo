"use client";
import { useCallback, useEffect, useState } from "react";
import { loadSession } from "@/lib/auth-client";

/**
 * Phase 1 ecosystem panel: booking/payment links, CSV import, personal API
 * keys, outbound webhooks, Instantly BYO-key connector. Every button calls
 * the real API; errors are shown plainly, never fake success.
 */
export default function Ecosystem({ clients }: { clients: Array<{ id: string; name: string; email: string | null }> }) {
  const [state, setState] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [bookingUrl, setBookingUrl] = useState("");
  const [paymentUrl, setPaymentUrl] = useState("");
  const [profile, setProfile] = useState<any>(null);
  const [csvRows, setCsvRows] = useState<any[]>([]);
  const [csvName, setCsvName] = useState("");
  const [keyName, setKeyName] = useState("Zapier / Make / n8n");
  const [keyScopes, setKeyScopes] = useState("read");
  const [newKey, setNewKey] = useState("");
  const [hookUrl, setHookUrl] = useState("");
  const [hookSecret, setHookSecret] = useState("");
  const [instKey, setInstKey] = useState("");
  const [instClient, setInstClient] = useState("");

  const authH = useCallback(() => ({
    Authorization: `Bearer ${loadSession()?.access_token || ""}`,
    "Content-Type": "application/json",
  }), []);

  const load = useCallback(async () => {
    const [eco, prof] = await Promise.all([
      fetch("/api/ecosystem", { headers: authH() }).then((r) => r.json()).catch(() => null),
      fetch("/api/profile", { headers: authH() }).then((r) => r.json()).catch(() => null),
    ]);
    if (eco) setState(eco);
    if (prof?.profile) {
      setProfile(prof.profile);
      setBookingUrl(prof.profile.bookingUrl || "");
      setPaymentUrl(prof.profile.paymentUrl || "");
    }
  }, [authH]);
  useEffect(() => { load(); }, [load]);

  async function act(body: any, okMsg?: string): Promise<any | null> {
    setBusy(true);
    try {
      const r = await fetch("/api/ecosystem", { method: "POST", headers: authH(), body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(d.error || "Could not do that. Try again."); return null; }
      if (okMsg) setMsg(okMsg);
      await load();
      return d;
    } catch { setMsg("Could not reach Thawlo. Check your connection."); return null; }
    finally { setBusy(false); }
  }

  async function saveLinks() {
    if (!profile) { setMsg("Profile still loading. Try again in a second."); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/profile", { method: "POST", headers: authH(),
        body: JSON.stringify({ ...profile, bookingUrl, paymentUrl }) });
      const d = await r.json().catch(() => ({}));
      setMsg(r.ok ? "Links saved. They now appear in your follow-up, proposal and reply messages."
                  : d.error || "Could not save links.");
      if (r.ok) await load();
    } catch { setMsg("Could not save links."); }
    finally { setBusy(false); }
  }

  function parseCsv(text: string) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) { setMsg("CSV needs a header row plus at least one client row."); return; }
    const split = (line: string) => {
      const out: string[] = []; let cur = "", q = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
        else if (ch === '"') q = true;
        else if (ch === ",") { out.push(cur.trim()); cur = ""; }
        else cur += ch;
      }
      out.push(cur.trim()); return out;
    };
    const head = split(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
    const pick = (row: string[], names: string[]) => {
      const i = head.findIndex((h) => names.includes(h));
      return i >= 0 ? row[i] || "" : "";
    };
    const rows = lines.slice(1, 201).map((line) => {
      const r = split(line);
      const stageRaw = pick(r, ["stage", "status"]).toLowerCase();
      const segRaw = pick(r, ["segment", "list", "type"]).toLowerCase();
      return {
        name: pick(r, ["name", "client", "clientname", "fullname"]),
        company: pick(r, ["company", "business", "organization", "organisation"]),
        email: pick(r, ["email", "mail"]),
        phone: pick(r, ["phone", "mobile", "whatsapp"]),
        dealValue: pick(r, ["dealvalue", "value", "amount", "price"]) || null,
        stage: ["silent", "following", "replied", "won", "lost"].includes(stageRaw) ? stageRaw : "silent",
        segment: segRaw.includes("past") ? "past" : segRaw.includes("proposal") ? "proposal" : "warm",
        notes: pick(r, ["notes", "note"]),
      };
    }).filter((r) => r.name);
    setCsvRows(rows);
    setMsg(rows.length ? `${rows.length} clients ready to import. Duplicates are skipped automatically.`
                       : "No client names found. First column should be name.");
  }

  const flags = state?.flags || { ecosystem: true, instantly: true, api: true };
  if (state && !flags.ecosystem) {
    return <div className="dash-card"><span className="mono">Ecosystem tools</span>
      <p>These tools are switched off by the admin right now.</p></div>;
  }

  return (
    <div className="eco-wrap">
      {state?.setupNeeded && <div className="dash-card setup-card"><span className="mono">One setup step left</span>
        <p>{state.notice}</p></div>}

      <div className="dash-card">
        <span className="mono">Booking and payment links</span>
        <p>Save your Calendly (or any booking) link and your Stripe, Gumroad, or any payment link.
          Thawlo puts them into follow-up, proposal, and reply messages with one click.</p>
        <div className="crm-form">
          <label className="wide">Booking link
            <input value={bookingUrl} maxLength={500} placeholder="calendly.com/you/30min" inputMode="url"
              onChange={(e) => setBookingUrl(e.target.value)} /></label>
          <label className="wide">Payment link
            <input value={paymentUrl} maxLength={500} placeholder="buy.stripe.com/… or your Gumroad link" inputMode="url"
              onChange={(e) => setPaymentUrl(e.target.value)} /></label>
        </div>
        <div className="crm-actions">
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={saveLinks}>Save my links</button>
          {bookingUrl && <a className="btn btn-ghost btn-sm" href={/^https?:\/\//.test(bookingUrl) ? bookingUrl : `https://${bookingUrl}`} target="_blank" rel="noreferrer">Open booking ↗</a>}
          {paymentUrl && <a className="btn btn-ghost btn-sm" href={/^https?:\/\//.test(paymentUrl) ? paymentUrl : `https://${paymentUrl}`} target="_blank" rel="noreferrer">Open payment ↗</a>}
        </div>
      </div>

      <div className="dash-card">
        <span className="mono">Import clients (CSV)</span>
        <p>Columns: name, company, email, phone, deal value, stage, segment (warm / past / proposal), notes.
          Preview first, duplicates skipped, errors shown. Past clients land in the Past-client list for reactivation.</p>
        <div className="crm-actions">
          <label className="btn btn-ghost btn-sm eco-file">Choose CSV file
            <input type="file" accept=".csv,text/csv" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              setCsvName(f.name); parseCsv(await f.text());
            }} /></label>
          {csvName && <span className="microcopy">{csvName} · {csvRows.length} rows</span>}
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || !csvRows.length}
            onClick={async () => {
              const d = await act({ action: "import-clients", rows: csvRows });
              if (d) setMsg(`Imported ${d.added} clients, skipped ${d.skipped} duplicates or bad rows.${d.errors?.length ? " " + d.errors.join(" ") : ""} Refresh Clients to see them.`);
              setCsvRows([]);
            }}>Import {csvRows.length || ""} clients</button>
        </div>
        {csvRows.length > 0 && <p className="microcopy">First rows: {csvRows.slice(0, 3).map((r) => r.name).join(", ")}{csvRows.length > 3 ? "…" : ""}</p>}
      </div>

      {flags.api && <div className="dash-card">
        <span className="mono">Thawlo API and webhooks</span>
        <p>Connect Zapier, Make, n8n, or your own tools. API: <code>GET /api/v1/clients</code>,{" "}
          <code>POST /api/v1/clients</code>, <code>GET /api/v1/due</code>, <code>POST /api/v1/clients/stage</code>{" "}
          with header <code>Authorization: Bearer your-key</code>. Limit 120 requests a minute per key.</p>
        <div className="crm-form">
          <label>Key name<input value={keyName} maxLength={80} onChange={(e) => setKeyName(e.target.value)} /></label>
          <label>Access<select value={keyScopes} onChange={(e) => setKeyScopes(e.target.value)}>
            <option value="read">Read only</option><option value="read_write">Read + write</option></select></label>
        </div>
        <div className="crm-actions">
          <button type="button" className="btn btn-primary btn-sm" disabled={busy}
            onClick={async () => {
              const d = await act({ action: "create-api-key", name: keyName, scopes: keyScopes });
              if (d?.key) { setNewKey(d.key); setMsg(d.note); }
            }}>Create API key</button>
        </div>
        {newKey && <p className="eco-secret"><code>{newKey}</code>
          <button type="button" className="btn btn-ghost btn-sm"
            onClick={() => navigator.clipboard.writeText(newKey).then(() => setMsg("API key copied."))}>Copy</button></p>}
        {(state?.apiKeys || []).length === 0
          ? <p className="microcopy">No API keys yet.</p>
          : <ul className="eco-list">{state.apiKeys.map((k: any) => (
            <li key={k.id}><span><b>{k.name}</b><small>{k.key_prefix} · {k.scopes === "read_write" ? "read + write" : "read only"}
              {k.revoked_at ? " · revoked" : k.last_used_at ? ` · last used ${new Date(k.last_used_at).toLocaleDateString()}` : " · never used"}</small></span>
              {!k.revoked_at && <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                onClick={() => act({ action: "revoke-api-key", id: k.id }, "Key revoked. Tools using it stop working now.")}>Revoke</button>}
            </li>))}</ul>}

        <div className="crm-form" style={{ marginTop: 14 }}>
          <label className="wide">Webhook link (from Zapier, Make, or n8n)
            <input value={hookUrl} maxLength={500} placeholder="https://hooks.zapier.com/…" inputMode="url"
              onChange={(e) => setHookUrl(e.target.value)} /></label>
        </div>
        <div className="crm-actions">
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || !hookUrl.trim()}
            onClick={async () => {
              const d = await act({ action: "create-webhook", url: hookUrl });
              if (d?.secret) { setHookSecret(d.secret); setHookUrl(""); setMsg(d.note); }
            }}>Add webhook</button>
        </div>
        <p className="microcopy">Events: client.created, touch.due, client.replied, client.won, client.lost.
          Signed with HMAC SHA-256 in the X-Thawlo-Signature header.</p>
        {hookSecret && <p className="eco-secret"><code>{hookSecret}</code>
          <button type="button" className="btn btn-ghost btn-sm"
            onClick={() => navigator.clipboard.writeText(hookSecret).then(() => setMsg("Webhook secret copied."))}>Copy</button></p>}
        {(state?.webhooks || []).length === 0
          ? <p className="microcopy">No webhooks yet.</p>
          : <ul className="eco-list">{state.webhooks.map((w: any) => (
            <li key={w.id}><span><b>{w.url}</b><small>{w.events}</small></span>
              <span className="eco-row-btns">
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                  onClick={async () => { const d = await act({ action: "test-webhook", id: w.id });
                    if (d) setMsg(d.ok ? "Test ping delivered." : `Test ping failed: ${d.detail}`); }}>Test ping</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                  onClick={() => act({ action: "delete-webhook", id: w.id }, "Webhook deleted.")}>Delete</button>
              </span></li>))}</ul>}
        {(state?.deliveries || []).length > 0 && <>
          <span className="mono">Recent deliveries</span>
          <ul className="eco-list">{state.deliveries.map((d: any) => (
            <li key={d.id}><span><b>{d.event}</b><small>{d.detail || ""} · {new Date(d.created_at).toLocaleString()}</small></span>
              <span className={`status-chip ${d.ok ? "st-replied" : "st-closed"}`}>{d.ok ? "sent" : "failed"}</span></li>))}</ul></>}
      </div>}

      {flags.instantly && <div className="dash-card">
        <span className="mono">Instantly connect (your own account)</span>
        <p>Thawlo does not provide email sending. If you already pay for Instantly, connect your own
          API key and Thawlo can create a draft revival campaign in your Instantly, stop on reply,
          and bring replies back here. Instantly API needs their Growth plan or above; webhooks need Hypergrowth.
          Find your key in Instantly: Settings, Integrations, API Keys.</p>
        {!state?.instantly?.connected ? <>
          <div className="crm-form">
            <label className="wide">Your Instantly API key
              <input type="password" value={instKey} maxLength={300} placeholder="Paste your key, it is encrypted and never shown again"
                onChange={(e) => setInstKey(e.target.value)} autoComplete="off" /></label>
          </div>
          <div className="crm-actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !instKey.trim()}
              onClick={async () => {
                const d = await act({ action: "instantly-connect", apiKey: instKey });
                if (d?.ok) { setInstKey(""); setMsg("Instantly connected. Your key is encrypted in Thawlo."); }
              }}>Connect my Instantly</button>
          </div>
        </> : <>
          <p className="microcopy">Connected{state.instantly.lastCheckedAt
            ? ` · checked ${new Date(state.instantly.lastCheckedAt).toLocaleString()}` : ""}.
            For instant reply updates on Hypergrowth, add this webhook link in Instantly:</p>
          <p className="eco-secret"><code>{state.instantly.webhookUrl}</code>
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => navigator.clipboard.writeText(state.instantly.webhookUrl).then(() => setMsg("Webhook link copied."))}>Copy</button></p>
          <div className="crm-form">
            <label className="wide">Client for a revival campaign (needs email)
              <select value={instClient} onChange={(e) => setInstClient(e.target.value)}>
                <option value="">Pick a client</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.email ? ` · ${c.email}` : " · no email"}</option>)}
              </select></label>
          </div>
          <div className="crm-actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !instClient}
              onClick={async () => {
                const d = await act({ action: "instantly-create-draft", clientId: instClient });
                if (d) setMsg(d.note);
              }}>Create draft campaign in Instantly</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
              onClick={async () => {
                const d = await act({ action: "instantly-poll" });
                if (d) setMsg(`Checked ${d.checked} campaigns in Instantly. Replies found: ${d.replied}.`);
              }}>Check for replies now</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
              onClick={() => act({ action: "instantly-disconnect" }, "Disconnected. Your key was deleted from Thawlo.")}>Disconnect</button>
          </div>
          {(state?.instantlyCampaigns || []).length === 0
            ? <p className="microcopy">No Instantly campaigns from Thawlo yet. Drafts never send until you activate.</p>
            : <ul className="eco-list">{state.instantlyCampaigns.map((r: any) => (
              <li key={r.id}><span><b>{r.campaign_name || "Revival campaign"}</b>
                <small>{r.lead_email || ""} · {r.status}{r.last_result ? ` · ${r.last_result}` : ""}</small></span>
                <span className="eco-row-btns">
                  {r.status !== "active" && <button type="button" className="btn btn-primary btn-sm" disabled={busy}
                    onClick={() => act({ action: "instantly-activate", recordId: r.id }, "Campaign activated in your Instantly. It stops when they reply.")}>Activate</button>}
                  {r.status === "active" && <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                    onClick={() => act({ action: "instantly-pause", recordId: r.id }, "Campaign paused in Instantly.")}>Pause</button>}
                </span></li>))}</ul>}
        </>}
      </div>}

      {msg && <p className="auth-notice" role="status">{msg}</p>}
    </div>
  );
}
