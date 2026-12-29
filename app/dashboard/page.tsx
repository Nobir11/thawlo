"use client";
import { useEffect, useState } from "react";
import { refreshSession, signOut, clearSession } from "@/lib/auth-client";

const foundingUrl = process.env.NEXT_PUBLIC_FOUNDING_URL || "mailto:nobir.contact@gmail.com?subject=Thawlo%20founding%20access";

export default function DashboardPage() {
  const [me, setMe] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    (async () => {
      const s = await refreshSession();
      if (!s?.access_token) { window.location.href = "/login"; return; }
      const res = await fetch("/api/me", { headers: { Authorization: `Bearer ${s.access_token}` } });
      if (res.status === 401) { clearSession(); window.location.href = "/login"; return; }
      setMe(await res.json());
    })();
  }, []);

  async function startTrial() {
    if (!me?.user?.email) return;
    setBusy(true);
    try {
      const res = await fetch("/api/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: me.user.email }) });
      const data = await res.json();
      setNotice(res.ok ? "7-day free trial is active. 5 full revivals unlocked." : data.error || "Trial could not start.");
      if (res.ok) setTimeout(() => window.location.reload(), 1200);
    } catch { setNotice("Trial could not start. Try again."); }
    finally { setBusy(false); }
  }

  async function logout() { await signOut(); window.location.href = "/"; }

  if (!me) return <main className="auth-wrap"><div className="auth-card"><h1>Thawlo</h1><p className="auth-sub">Loading your dashboard…</p></div></main>;

  const plan = me.entitlement?.plan;
  const planLabel = plan === "founding" ? "Founding · $49 once" : plan === "monthly" ? "Monthly · $19/mo" : plan === "trial" ? "7-day free trial" : "Free";

  return (
    <main className="dash-wrap">
      <header className="nav"><div className="wrap nav-inner">
        <a className="logo" href="/"><span className="logo-mark" aria-hidden="true" />Thawlo</a>
        <div className="nav-cta"><button className="btn btn-ghost btn-pill" onClick={logout}>Sign out</button></div>
      </div></header>
      <section className="wrap dash">
        <span className="mono eyebrow">Your dashboard</span>
        <h1>{me.user.email}</h1>
        <div className="dash-grid">
          <div className="dash-card"><span className="mono">Plan</span><strong>{planLabel}</strong>
            <p>{me.entitlement ? `${me.entitlement.runsPerMonth} revivals included` : "Free diagnosis is open. Trial unlocks the full revival."}</p></div>
          <div className="dash-card"><span className="mono">Used this month</span><strong>{me.usageThisMonth ?? 0}</strong>
            <p>Full revivals counted against your plan.</p></div>
        </div>
        {notice && <p className="auth-notice" role="status">{notice}</p>}
        <div className="dash-actions">
          <a className="btn btn-primary" href="/#demo">Run diagnosis →</a>
          {!me.entitlement && <button className="btn btn-ghost" onClick={startTrial} disabled={busy}>{busy ? "Starting…" : "Start 7-day free trial"}</button>}
          {plan !== "founding" && <a className="btn btn-ghost" href={foundingUrl}>Get founding · $49 once</a>}
        </div>
        <p className="microcopy">You send every message yourself. Thawlo drafts, you decide.</p>
      </section>
    </main>
  );
}
