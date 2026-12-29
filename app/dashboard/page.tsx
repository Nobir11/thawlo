"use client";
import { useCallback, useEffect, useState } from "react";
import { refreshSession, signOut, clearSession } from "@/lib/auth-client";

const foundingUrl = process.env.NEXT_PUBLIC_FOUNDING_URL || "mailto:nobir.contact@gmail.com?subject=Thawlo%20founding%20access";

type Revival = {
  id: string; score: number; verdict: string; status: string; created_at: string;
  diagnosis?: { stallReason?: string; touches?: Array<{ day: string; channel?: string; message: string; why?: string }> };
};

function nextStep(r: Revival): string {
  const ageDays = Math.floor((Date.now() - new Date(r.created_at).getTime()) / 864e5);
  if (r.status === "replied") return "They replied. Answer fast, within the hour. Offer one small next step. Book the call.";
  if (r.status === "closed") return "Closed. Let this one go. Put your time into clients with a better chance.";
  if (r.status === "sent") {
    if (ageDays >= 8) return "Day 8: send message 3. Give them an easy way to say no. That gets replies.";
    if (ageDays >= 3) return "Day 3: send message 2 with the helpful note. They can share it with a partner.";
    return "Message 1 is sent. Now wait. Do not send again before day 3.";
  }
  return r.score >= 45
    ? "Good chance. Send message 1 today, in the same chat. Change it into your own words first."
    : "Low chance. Send message 1 once. If still silent, let go. Save your time.";
}

function Bar({ used, total, label }: { used: number; total: number; label: string }) {
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  return (
    <div className="quota-bar">
      <div className="quota-bar-head"><span>{label}</span><b>{used} / {total}</b></div>
      <div className="quota-track"><span style={{ width: `${pct}%` }} className={pct >= 90 ? "hot" : ""} /></div>
    </div>
  );
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Consecutive days with a check, ending today or yesterday (so an evening streak is not lost at midnight). */
function streakDays(revivals: Revival[]): number {
  const days = new Set(revivals.map((r) => dayKey(new Date(r.created_at))));
  const cursor = new Date();
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Checks since Monday of this week (local time). */
function checksThisWeek(revivals: Revival[]): number {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return revivals.filter((r) => new Date(r.created_at) >= monday).length;
}

export default function DashboardPage() {
  const [me, setMe] = useState<any>(null);
  const [revivals, setRevivals] = useState<Revival[]>([]);
  const [profile, setProfile] = useState({ displayName: "", offer: "", voice: "", niche: "" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [token, setToken] = useState("");
  const [copiedTemplate, setCopiedTemplate] = useState<number | null>(null);

  const load = useCallback(async (tok: string) => {
    const headers = { Authorization: `Bearer ${tok}` };
    const [meRes, revRes, profRes] = await Promise.all([
      fetch("/api/me", { headers }), fetch("/api/revivals", { headers }), fetch("/api/profile", { headers }),
    ]);
    if (meRes.status === 401) { clearSession(); window.location.href = "/login"; return; }
    setMe(await meRes.json());
    const rev = await revRes.json().catch(() => ({}));
    setRevivals(rev.revivals ?? []);
    const prof = await profRes.json().catch(() => ({}));
    if (prof.profile) setProfile({ displayName: "", offer: "", voice: "", niche: "", ...prof.profile });
  }, []);

  useEffect(() => {
    (async () => {
      const s = await refreshSession();
      if (!s?.access_token) { window.location.href = "/login"; return; }
      setToken(s.access_token);
      await load(s.access_token);
    })();
  }, [load]);

  async function startTrial() {
    if (!me?.user?.email) return;
    setBusy(true);
    try {
      const res = await fetch("/api/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: me.user.email }) });
      const data = await res.json();
      setNotice(res.ok ? "Your 7-day free trial is on. Bring back 5 clients." : data.error || "Trial could not start.");
      if (res.ok) await load(token);
    } catch { setNotice("Trial could not start. Try again."); }
    finally { setBusy(false); }
  }

  async function setStatus(id: string, status: string) {
    setRevivals((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)));
    await fetch("/api/revivals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id, status }),
    }).catch(() => {});
  }

  async function saveProfile() {
    setBusy(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(profile),
      });
      setNotice(res.ok ? "Saved. Your next messages will sound more like you." : "Could not save. Try again.");
    } catch { setNotice("Could not save. Try again."); }
    finally { setBusy(false); }
  }

  async function logout() { await signOut(); window.location.href = "/"; }

  if (!me) return <main className="auth-wrap"><div className="auth-card"><h1>Thawlo</h1><p className="auth-sub">Loading your account…</p></div></main>;

  const q = me.quota;
  const plan = me.entitlement?.plan;
  const fmt = (iso?: string | null) => iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const streak = streakDays(revivals);
  const weekChecks = checksThisWeek(revivals);
  const sentCount = revivals.filter((r) => r.status === "sent" || r.status === "replied").length;
  const repliedCount = revivals.filter((r) => r.status === "replied").length;
  const replyRate = sentCount > 0 ? Math.round((repliedCount / sentCount) * 100) : null;
  const templates: Array<{ day: string; message: string; verdict: string }> = [];
  const seenMessages = new Set<string>();
  for (const r of revivals) {
    for (const t of r.diagnosis?.touches ?? []) {
      const message = (t.message || "").trim();
      if (!message || seenMessages.has(message)) continue;
      seenMessages.add(message);
      templates.push({ day: t.day || "Message", message, verdict: r.verdict });
    }
  }
  async function copyTemplate(message: string, index: number) {
    try {
      await navigator.clipboard.writeText(message);
      setCopiedTemplate(index);
      setTimeout(() => setCopiedTemplate(null), 1600);
    } catch { /* clipboard unavailable */ }
  }

  return (
    <main className="dash-wrap">
      <header className="nav"><div className="wrap nav-inner">
        <a className="logo" href="/"><img className="logo-img" src="/thawlo-logo.png" alt="" width={34} height={34} />Thawlo</a>
        <div className="nav-cta">
          <a className="btn btn-primary btn-pill" href="/#demo">New silent client</a>
          <button className="btn btn-ghost btn-pill" onClick={logout}>Sign out</button>
        </div>
      </div></header>

      <section className="wrap dash">
        <span className="mono eyebrow">Your silent clients</span>
        <h1>{profile.displayName || me.user.email}</h1>
        <p className="dash-sub">{me.user.email} · {me.planLabel}{me.entitlement?.expiresAt ? ` · ends ${fmt(me.entitlement.expiresAt)}` : ""}</p>

        {notice && <p className="auth-notice" role="status">{notice}</p>}

        <div className="dash-grid">
          <div className="dash-card quota-card">
            <span className="mono">Your limit</span>
            <strong>{q.remainingToday} left today</strong>
            <Bar used={q.usedToday} total={q.daily} label="Today" />
            <Bar used={q.usedPeriod} total={q.period} label={q.periodLabel} />
            <p>Daily limit starts fresh {fmt(q.dailyResetAt)} (midnight UTC). Plan limit starts fresh {fmt(q.periodResetAt)}.</p>
          </div>
          <div className="dash-card">
            <span className="mono">What each plan gives</span>
            <ul className="plan-limits">
              <li className={plan === "trial" ? "on" : ""}>Trial · 5 clients in 7 days</li>
              <li className={me.planLabel.includes("sprint") ? "on" : ""}>Sprint $29 · 5 a day, 15 clients in 14 days</li>
              <li className={plan === "monthly" && !me.entitlement?.expiresAt ? "on" : ""}>Monthly $19 · 5 a day, 50 clients a month</li>
              <li className={plan === "founding" ? "on" : ""}>Founding $49 · 10 a day, 100 clients a month, for life</li>
            </ul>
          </div>
        </div>

        <div className="dash-actions">
          <a className="btn btn-primary" href="/#demo">Check a silent client →</a>
          {!me.entitlement && <button className="btn btn-ghost" onClick={startTrial} disabled={busy}>{busy ? "Starting…" : "Start 7-day free trial"}</button>}
          {plan !== "founding" && <a className="btn btn-ghost" href={foundingUrl}>Get founding · $49 once</a>}
        </div>

        <h2 className="dash-h2">Your rhythm</h2>
        <div className="dash-grid retention-grid">
          <div className="dash-card">
            <span className="mono">Day streak</span>
            <strong>{streak} {streak === 1 ? "day" : "days"}</strong>
            <p>{streak > 0
              ? "Days in a row you checked a silent client. Small and steady wins replies."
              : "Check one silent client today to start your streak."}</p>
          </div>
          <div className="dash-card">
            <span className="mono">Weekly goal</span>
            <strong>{Math.min(weekChecks, 5)} / 5 checks</strong>
            <Bar used={Math.min(weekChecks, 5)} total={5} label="This week (from Monday)" />
            <p>{weekChecks >= 5
              ? "Goal done for this week. Now wait for replies and answer fast."
              : `${5 - weekChecks} more ${5 - weekChecks === 1 ? "check" : "checks"} to hit your goal this week.`}</p>
          </div>
          <div className="dash-card">
            <span className="mono">Replies</span>
            <strong>{replyRate === null ? "No sends yet" : `${replyRate}% replied`}</strong>
            <div className="reply-chart" role="img"
              aria-label={replyRate === null ? "No messages marked sent yet" : `${repliedCount} replies from ${sentCount} sent`}>
              <div className="reply-row"><span>Sent</span>
                <div className="reply-track"><span className="reply-bar sent" style={{ width: sentCount ? "100%" : "0%" }} /></div>
                <b>{sentCount}</b></div>
              <div className="reply-row"><span>Replied</span>
                <div className="reply-track"><span className="reply-bar replied" style={{ width: sentCount ? `${(repliedCount / sentCount) * 100}%` : "0%" }} /></div>
                <b>{repliedCount}</b></div>
            </div>
            <p>{replyRate === null
              ? "Mark a client as sent below. Your reply rate will show here, honestly."
              : "From the clients you marked sent and replied. Your own numbers, nothing added."}</p>
          </div>
        </div>

        <h2 className="dash-h2">Your silent clients</h2>
        {revivals.length === 0 ? (
          <div className="dash-card"><p>Nothing saved yet. Check a silent client while signed in. It will show here, with what to do next.</p>
          <a className="btn btn-primary" href="/#demo" style={{ marginTop: 14 }}>Bring back my first client</a></div>
        ) : (
          <div className="revival-list">
            {revivals.map((r) => (
              <article className="revival-card" key={r.id}>
                <div className="revival-head">
                  <span className={`score-chip ${r.score >= 45 ? "warm" : "cold"}`}>{r.score}</span>
                  <div>
                    <b>{r.verdict}</b>
                    <p>{new Date(r.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {r.diagnosis?.stallReason ?? ""}</p>
                  </div>
                  <span className={`status-chip st-${r.status}`}>{r.status}</span>
                </div>
                {r.diagnosis?.touches?.[0] && <p className="revival-touch">“{r.diagnosis.touches[0].message}”</p>}
                <p className="next-step"><b>Do this next:</b> {nextStep(r)}</p>
                <div className="status-row" role="group" aria-label="Update status">
                  {["draft", "sent", "replied", "closed"].map((st) => (
                    <button key={st} type="button" className={r.status === st ? "on" : ""} onClick={() => setStatus(r.id, st)}>{st}</button>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}

        <h2 className="dash-h2">Your saved messages</h2>
        {templates.length === 0 ? (
          <div className="dash-card"><p>No saved messages yet. Check a silent client and your 3 messages will be kept here, ready to copy again.</p></div>
        ) : (
          <div className="template-list">
            {templates.map((t, i) => (
              <article className="template-card" key={`${t.day}-${i}`}>
                <button type="button" className="link-btn copy-btn" onClick={() => copyTemplate(t.message, i)}>
                  {copiedTemplate === i ? "Copied" : "Copy"}
                </button>
                <span className="mono">{t.day}</span>
                <p className="template-msg">{t.message}</p>
                <p className="template-from">From: {t.verdict}</p>
              </article>
            ))}
          </div>
        )}

        <h2 className="dash-h2">Your voice</h2>
        <div className="dash-card profile-card">
          <p>Tell Thawlo how you talk. Your messages will sound like you, not like a robot.</p>
          <div className="profile-grid">
            <label>Your name<input value={profile.displayName} maxLength={80} onChange={(e) => setProfile({ ...profile, displayName: e.target.value })} placeholder="Nobir" /></label>
            <label>Your niche<input value={profile.niche} maxLength={120} onChange={(e) => setProfile({ ...profile, niche: e.target.value })} placeholder="Coaching, design, consulting..." /></label>
            <label>Your offer and price<input value={profile.offer} maxLength={500} onChange={(e) => setProfile({ ...profile, offer: e.target.value })} placeholder="90-day system, $1,500" /></label>
            <label>Voice sample<textarea value={profile.voice} maxLength={2000} rows={3} onChange={(e) => setProfile({ ...profile, voice: e.target.value })} placeholder="Paste 2-3 messages in your normal tone." /></label>
          </div>
          <button className="btn btn-primary" onClick={saveProfile} disabled={busy}>{busy ? "Saving…" : "Save my voice"}</button>
        </div>

        <p className="microcopy">You send every message yourself. Thawlo writes, you decide. Your limit starts fresh on its own.</p>
      </section>
    </main>
  );
}
