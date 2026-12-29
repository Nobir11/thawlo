"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { loadSession, refreshSession } from "@/lib/auth-client";

type Customer = {
  id: string; email: string; name: string; joined: string; plan: string;
  entStatus: string; expiresAt: string | null; provider: string; checks: number;
  lastActive: string;
  revivals: Array<{ id: string; score: number | null; verdict: string | null; status: string; createdAt: string }>;
};
type Data = {
  overview: Record<string, any>;
  charts: { days: string[]; signupByDay: number[]; checksByDay: number[]; plans: Record<string, number> };
  customers: Customer[];
  leads: Array<{ id: string; email: string; source: string | null; created_at: string }>;
  feedback: Array<{ id: string; email: string | null; message: string; created_at: string }>;
  feedbackReady: boolean;
  settings: { announcement: string; foundingSpots: string; maintenance: string };
  health: Record<string, boolean>;
};

const PLAN_COLORS: Record<string, string> = {
  free: "#93a4b8", trial: "#7dd8f0", sprint: "#ffb020", monthly: "#ff5da2", founding: "#ff5c1c",
};
const fmtDate = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function Bars({ values, days, color }: { values: number[]; days: string[]; color: string }) {
  const max = Math.max(1, ...values);
  return (
    <div className="adm-bars" role="img" aria-label="Last 14 days chart">
      {values.map((v, i) => (
        <div key={days[i]} className="adm-bar-col" title={`${days[i]}: ${v}`}>
          <span className="adm-bar-num">{v || ""}</span>
          <div className="adm-bar" style={{ height: `${Math.max(3, (v / max) * 100)}%`, background: color }} />
          <span className="adm-bar-day">{days[i].slice(8)}</span>
        </div>
      ))}
    </div>
  );
}
function Donut({ plans }: { plans: Record<string, number> }) {
  const total = Math.max(1, Object.values(plans).reduce((a, b) => a + b, 0));
  let acc = 0;
  const stops = Object.entries(plans).map(([k, v]) => {
    const start = (acc / total) * 360; acc += v;
    const end = (acc / total) * 360;
    return `${PLAN_COLORS[k]} ${start}deg ${end}deg`;
  }).join(", ");
  return (
    <div className="adm-donut-wrap">
      <div className="adm-donut" style={{ background: `conic-gradient(${stops})` }}>
        <div className="adm-donut-hole"><b>{total === 1 && !Object.values(plans).some(Boolean) ? 0 : total}</b><span>people</span></div>
      </div>
      <ul className="adm-legend">
        {Object.entries(plans).map(([k, v]) => (
          <li key={k}><i style={{ background: PLAN_COLORS[k] }} />{k} · {v}</li>
        ))}
      </ul>
    </div>
  );
}

export default function Admin() {
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<"loading" | "denied" | "ready" | "error">("loading");
  const [tab, setTab] = useState<"overview" | "customers" | "leads" | "content" | "health">("overview");
  const [query, setQuery] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [selected, setSelected] = useState<Customer | null>(null);
  const [msg, setMsg] = useState("");
  const [settings, setSettings] = useState({ announcement: "", foundingSpots: "", maintenance: "" });

  const load = useCallback(async () => {
    const s = (await refreshSession()) ?? loadSession();
    if (!s?.access_token) { setState("denied"); return; }
    const res = await fetch("/api/admin/overview", { headers: { Authorization: `Bearer ${s.access_token}` } });
    if (res.status === 401 || res.status === 403) { setState("denied"); return; }
    if (!res.ok) { setState("error"); return; }
    const d = (await res.json()) as Data;
    setData(d); setSettings(d.settings); setState("ready");
  }, []);
  useEffect(() => { load(); }, [load]);

  async function act(action: string, email?: string, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    const s = loadSession();
    setMsg("Working…");
    const res = await fetch("/api/admin/action", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s?.access_token}` },
      body: JSON.stringify(action === "save-settings" ? { action, ...settings } : { action, email }),
    });
    const d = await res.json().catch(() => ({}));
    setMsg(res.ok ? "Done. Saved." : d.error || "Something went wrong.");
    if (res.ok) { setSelected(null); load(); }
  }

  const customers = useMemo(() => {
    if (!data) return [];
    return data.customers.filter((c) =>
      (planFilter === "all" || c.plan === planFilter) &&
      (c.email.toLowerCase().includes(query.toLowerCase()) || c.name.toLowerCase().includes(query.toLowerCase())));
  }, [data, query, planFilter]);

  function exportCsv() {
    if (!data) return;
    const rows = [["email", "source", "joined"], ...data.leads.map((l) => [l.email, l.source || "", l.created_at])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "thawlo-leads.csv"; a.click();
    URL.revokeObjectURL(a.href);
  }

  if (state === "loading") return <main className="adm"><p className="adm-muted">Loading your control room…</p></main>;
  if (state === "denied") return (
    <main className="adm"><div className="adm-card adm-center">
      <h1>Owner only</h1>
      <p className="adm-muted">Sign in with the owner email to open the control room.</p>
      <a className="btn btn-primary" href="/login">Sign in</a>
    </div></main>
  );
  if (state === "error" || !data) return <main className="adm"><p className="adm-muted">Could not load. Refresh and try again.</p></main>;

  const o = data.overview;
  const funnelMax = Math.max(1, o.funnel.draft, o.funnel.sent, o.funnel.replied, o.funnel.closed);

  return (
    <main className="adm">
      <header className="adm-head">
        <div>
          <span className="mono c-thaw">Thawlo control room</span>
          <h1>Your business, one screen.</h1>
          <p className="adm-muted">People, money, checks, content. Simple words, real numbers.</p>
        </div>
        <div className="adm-head-btns">
          <a className="btn btn-ghost btn-pill" href="/">Site</a>
          <a className="btn btn-ghost btn-pill" href="/dashboard">My account</a>
          <button className="btn btn-primary btn-pill" onClick={load}>Refresh</button>
        </div>
      </header>

      <nav className="adm-tabs" aria-label="Admin sections">
        {(["overview", "customers", "leads", "content", "health"] as const).map((t) => (
          <button key={t} className={tab === t ? "adm-tab on" : "adm-tab"} onClick={() => setTab(t)}>
            {t === "overview" ? "Overview" : t === "customers" ? `Customers (${data.customers.length})` : t === "leads" ? `Leads (${data.leads.length})` : t === "content" ? "Site content" : "Health & fixes"}
          </button>
        ))}
      </nav>
      {msg && <p className="adm-msg" role="status">{msg}</p>}

      {tab === "overview" && (
        <>
          <div className="adm-stats">
            {[
              ["Sign-ups", o.signups], ["On free trial", o.trial], ["Paid people", o.paid],
              ["Money (estimate)", `$${o.revenueEstimate}`], ["Checks today", o.checksToday],
              ["Checks this week", o.checksWeek], ["Checks this month", o.checksMonth],
              ["Avg reply chance", o.avgScore ?? "—"], ["Leads waiting", o.leads],
              ["Free → trial", `${o.convTrial}%`], ["Trial → paid", `${o.convPaid}%`],
            ].map(([label, v]) => (
              <div key={String(label)} className="adm-stat"><b>{v}</b><span>{label}</span></div>
            ))}
          </div>
          <p className="adm-muted adm-note">Money is an estimate from plans (founding $49, sprint $29, monthly $19) until Gumroad is connected.</p>
          <div className="adm-grid2">
            <div className="adm-card"><h3>New sign-ups · last 14 days</h3><Bars values={data.charts.signupByDay} days={data.charts.days} color="#7dd8f0" /></div>
            <div className="adm-card"><h3>Client checks · last 14 days</h3><Bars values={data.charts.checksByDay} days={data.charts.days} color="#ff5c1c" /></div>
            <div className="adm-card"><h3>People by plan</h3><Donut plans={data.charts.plans} /></div>
            <div className="adm-card">
              <h3>Did clients reply?</h3>
              {(["draft", "sent", "replied", "closed"] as const).map((k) => (
                <div key={k} className="adm-funnel-row">
                  <span>{k === "draft" ? "Message ready" : k === "sent" ? "Message sent" : k === "replied" ? "Client replied" : "Closed"}</span>
                  <div className="adm-funnel-track"><div style={{ width: `${(o.funnel[k] / funnelMax) * 100}%` }} /></div>
                  <b>{o.funnel[k]}</b>
                </div>
              ))}
              <p className="adm-muted">This is the real result. Replies mean the product works.</p>
            </div>
          </div>
        </>
      )}

      {tab === "customers" && (
        <div className="adm-card">
          <div className="adm-tools">
            <input placeholder="Search email or name…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search customers" />
            <select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)} aria-label="Filter by plan">
              <option value="all">All plans</option><option value="free">Free</option><option value="trial">Trial</option>
              <option value="sprint">Sprint $29</option><option value="monthly">Monthly $19</option><option value="founding">Founding $49</option>
            </select>
          </div>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Person</th><th>Plan</th><th>Joined</th><th>Checks</th><th>Last active</th><th></th></tr></thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id + c.email}>
                    <td><b>{c.email}</b>{c.name && <span className="adm-muted"> · {c.name}</span>}</td>
                    <td><span className="adm-pill" style={{ borderColor: PLAN_COLORS[c.plan], color: PLAN_COLORS[c.plan] }}>{c.plan}</span></td>
                    <td>{fmtDate(c.joined)}</td><td>{c.checks}</td><td>{fmtDate(c.lastActive)}</td>
                    <td><button className="adm-link" onClick={() => setSelected(c)}>Open</button></td>
                  </tr>
                ))}
                {!customers.length && <tr><td colSpan={6} className="adm-muted">No one here yet. Share the free check link.</td></tr>}
              </tbody>
            </table>
          </div>
          {selected && (
            <div className="adm-detail">
              <div className="adm-detail-head">
                <h3>{selected.email}</h3>
                <button className="adm-link" onClick={() => setSelected(null)}>Close</button>
              </div>
              <p className="adm-muted">
                Plan: <b>{selected.plan}</b> · Status: {selected.entStatus}
                {selected.expiresAt && ` · Ends ${fmtDate(selected.expiresAt)}`}
                {selected.provider && ` · From ${selected.provider}`} · Checks used: {selected.checks}
              </p>
              <div className="adm-actions">
                <button onClick={() => act("grant-trial", selected.email, `Give ${selected.email} a 7-day free trial?`)}>Give 7-day trial</button>
                <button onClick={() => act("extend-trial", selected.email, `Add 7 more trial days for ${selected.email}?`)}>Trial +7 days</button>
                <button onClick={() => act("grant-founding", selected.email, `Give ${selected.email} founding access ($49 plan)?`)}>Give founding</button>
                <button onClick={() => act("grant-sprint", selected.email, `Give ${selected.email} the 14-day sprint?`)}>Give sprint</button>
                <button className="danger" onClick={() => act("cancel", selected.email, `Cancel access for ${selected.email}?`)}>Cancel access</button>
              </div>
              <h4>Their silent clients</h4>
              {selected.revivals.length ? (
                <ul className="adm-list">
                  {selected.revivals.map((r) => (
                    <li key={r.id}><b>{r.score ?? "—"}/100</b> · {r.verdict || "Checked"} · {r.status} · {fmtDate(r.createdAt)}</li>
                  ))}
                </ul>
              ) : <p className="adm-muted">No checks saved yet.</p>}
            </div>
          )}
        </div>
      )}

      {tab === "leads" && (
        <div className="adm-card">
          <div className="adm-detail-head"><h3>Leads waiting</h3><button className="btn btn-primary btn-pill" onClick={exportCsv} disabled={!data.leads.length}>Export CSV</button></div>
          {data.leads.length ? (
            <ul className="adm-list">{data.leads.map((l) => <li key={l.id}><b>{l.email}</b> · {l.source || "site"} · {fmtDate(l.created_at)}</li>)}</ul>
          ) : <p className="adm-muted">No leads yet. The free check and trial bring them in.</p>}
        </div>
      )}

      {tab === "content" && (
        <div className="adm-card adm-form">
          <h3>Change the site, no code</h3>
          <label>Top banner text<input placeholder="e.g. Founding price ends soon. 25 spots only." value={settings.announcement} maxLength={300} onChange={(e) => setSettings({ ...settings, announcement: e.target.value })} /></label>
          <label>Founding spots left (number)<input placeholder="e.g. 19" inputMode="numeric" value={settings.foundingSpots} onChange={(e) => setSettings({ ...settings, foundingSpots: e.target.value })} /></label>
          <label>Maintenance note<input placeholder="Leave empty when all is well." value={settings.maintenance} maxLength={300} onChange={(e) => setSettings({ ...settings, maintenance: e.target.value })} /></label>
          <button className="btn btn-primary" onClick={() => act("save-settings")}>Save to live site</button>
          <p className="adm-muted">Empty banner = no banner shown. Spots empty = site shows the normal text.</p>
        </div>
      )}

      {tab === "health" && (
        <div className="adm-grid2">
          <div className="adm-card">
            <h3>System health</h3>
            <ul className="adm-list">
              <li>{data.health.supabase ? "✅" : "❌"} Database (Supabase) {data.health.supabase ? "connected" : "not connected"}</li>
              <li>{data.health.llm ? "✅" : "⚠️"} AI brain {data.health.llm ? "connected" : "not yet. Answers are rule-based. Add a free API key."}</li>
              <li>{data.health.gumroad ? "✅" : "⚠️"} Gumroad checkout {data.health.gumroad ? "connected" : "not yet. $49 button opens email."}</li>
              <li>{data.health.upstash ? "✅" : "⚠️"} Strong rate limit {data.health.upstash ? "on" : "basic. Add Upstash before a big push."}</li>
              <li>{data.health.turnstile ? "✅" : "⚠️"} Bot check {data.health.turnstile ? "on" : "off. Add Turnstile before ads."}</li>
            </ul>
            <h4>Fix next, in order</h4>
            <ol className="adm-list">
              <li>Connect Gumroad product link, test a $0 sale.</li>
              <li>Add free AI API key, check answer quality on real chats.</li>
              <li>Custom email sender, so magic links never hit the free limit.</li>
              <li>Upstash + Turnstile before Product Hunt or ads.</li>
              <li>Claim thawlo.com and social names.</li>
            </ol>
          </div>
          <div className="adm-card">
            <h3>People said</h3>
            {!data.feedbackReady && <p className="adm-muted">Feedback box starts after the admin SQL runs.</p>}
            {data.feedback.length ? (
              <ul className="adm-list">{data.feedback.map((f) => <li key={f.id}>{f.message}<span className="adm-muted"> · {f.email || "guest"} · {fmtDate(f.created_at)}</span></li>)}</ul>
            ) : data.feedbackReady && <p className="adm-muted">No feedback yet.</p>}
          </div>
        </div>
      )}
    </main>
  );
}
