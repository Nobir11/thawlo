"use client";

import { useEffect, useState } from "react";
import ScoreRing from "./ScoreRing";
import { deterministicDiagnosis, SAMPLE_THREAD } from "@/lib/deterministic";
import type { DiagnoseResponse } from "@/lib/types";

const MAX = 12_000;
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const staticExport = process.env.NEXT_PUBLIC_STATIC_EXPORT === "1";
const foundingUrl =
  process.env.NEXT_PUBLIC_FOUNDING_URL || "mailto:nobir.contact@gmail.com?subject=Thawlo%20founding%20access";

export default function Demo() {
  const [thread, setThread] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DiagnoseResponse | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [email, setEmail] = useState("");
  const [waitlistMsg, setWaitlistMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!turnstileSiteKey || staticExport) return;
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
    script.async = true;
    document.body.appendChild(script);
    return () => { script.remove(); };
  }, []);

  async function run(text: string) {
    const value = text.trim();
    if (value.length < 40) {
      setError("Paste a bit more of the thread first, or use the sample.");
      return;
    }
    setBusy(true);
    setError(null);
    setWaitlistMsg(null);

    // Static hosting (GitHub Pages) has no API route: run the same
    // rule-based diagnosis in the browser and label it honestly.
    if (staticExport) {
      setData({
        status: "complete",
        source: "deterministic",
        cached: false,
        notice: "Demo mode: this static page runs the instant rule-based diagnosis in your browser. The full AI version runs on the server deployment.",
        result: deterministicDiagnosis(value.slice(-MAX)),
      });
      setBusy(false);
      return;
    }

    try {
      const tokenInput = document.querySelector<HTMLInputElement>(
        'input[name="cf-turnstile-response"]',
      );
      const res = await fetch("/api/diagnose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thread: value, turnstileToken: tokenInput?.value }),
      });
      const json = (await res.json().catch(() => null)) as
        | (DiagnoseResponse & { error?: string })
        | null;
      if (!json) throw new Error("bad response");
      if (!res.ok && res.status !== 202) {
        setError(json.error || "Something went wrong. Try again in a minute.");
        return;
      }
      setData(json);
    } catch {
      // API unreachable (static host, offline, cold failure): honest
      // in-browser fallback instead of a dead end.
      setData({
        status: "complete",
        source: "deterministic",
        cached: false,
        notice: "Demo mode: the diagnosis API is unreachable here, so this is the instant rule-based diagnosis, computed in your browser. Nothing was sent anywhere.",
        result: deterministicDiagnosis(value.slice(-MAX)),
      });
    } finally {
      setBusy(false);
    }
  }

  async function joinWaitlist() {
    setWaitlistMsg(null);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const json = (await res.json().catch(() => ({}))) as { stored?: boolean; error?: string };
      setWaitlistMsg(
        json.stored
          ? "You're on the list. Founding price stays locked for you."
          : json.error || "Could not save that just now.",
      );
    } catch {
      setWaitlistMsg("Waitlist is unreachable in demo mode. Email nobir.contact@gmail.com to be added by hand.");
    }
  }

  async function copy(text: string, index: number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(index);
      setTimeout(() => setCopied(null), 1600);
    } catch { /* clipboard unavailable */ }
  }

  const result = data?.result;

  return (
    <div className="panel demo-panel" id="demo-panel">
      <label className="mono" htmlFor="thread" style={{ color: "var(--muted)", display: "block", marginBottom: 12 }}>
        Paste the silent thread
      </label>
      <textarea
        id="thread"
        value={thread}
        maxLength={MAX}
        onChange={(e) => setThread(e.target.value)}
        placeholder={"Sarah: Sounds good, let me check with my partner.\nYou: Of course, sending the summary now.\nSeen · 21 days ago"}
        aria-label="Paste your silent lead thread"
      />
      <div className="demo-meta">
        <p className="privacy-line">
          <b>Private by design:</b> your thread is used only for this diagnosis, never sold, never used to train anything by us. Remove names if you prefer.
        </p>
        <span className="mono char-count">{thread.length.toLocaleString()} / {MAX.toLocaleString()}</span>
      </div>

      {turnstileSiteKey && !staticExport ? (
        <div className="cf-turnstile" data-sitekey={turnstileSiteKey} style={{ marginBottom: 16 }} />
      ) : null}

      <div className="demo-actions">
        <button className="btn btn-primary" onClick={() => run(thread)} disabled={busy}>
          {busy ? "Reading the thread…" : "Diagnose this thread"}
        </button>
        <button
          className="link-btn"
          onClick={() => { setThread(SAMPLE_THREAD); void run(SAMPLE_THREAD); }}
          disabled={busy}
        >
          Use a sample thread
        </button>
      </div>
      <p className="microcopy">Free · No sign-up · You send every message yourself. Thawlo never messages anyone for you.</p>

      {error ? <p className="demo-error" role="alert">{error}</p> : null}

      {data?.notice ? (
        <div className="notice" role="status">
          <span className="mono">
            {data.status === "complete" ? "Heads up" : data.status === "queued" ? "In the queue" : "Today's cap reached"}
            {data.queue ? ` · #${data.queue.position} · about ${data.queue.etaMinutes} min` : ""}
          </span>
          {data.notice}
          {data.status !== "complete" ? (
            <div className="waitlist">
              <input
                type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="you@email.com" aria-label="Email for the waitlist"
              />
              <button className="btn btn-primary" onClick={joinWaitlist}>Lock founding price</button>
            </div>
          ) : null}
          {waitlistMsg ? <p style={{ marginTop: 10 }}>{waitlistMsg}</p> : null}
        </div>
      ) : null}

      {result ? (
        <div className="result" aria-live="polite">
          <div className="result-top">
            <ScoreRing score={result.score} size={104} />
            <div>
              <p className="verdict">{result.verdict}</p>
              <p className="stall">{result.stallReason}</p>
              <p className="mono" style={{ color: "var(--muted)", marginTop: 10 }}>
                {data?.source === "llm" ? `Full AI diagnosis${data.provider ? ` · ${data.provider}` : ""}` :
                 data?.source === "cache" ? "Instant · cached diagnosis" : "Instant rule-based diagnosis"}
              </p>
            </div>
          </div>

          <ul className="evidence">
            {result.evidence.map((line) => <li key={line}>{line}</li>)}
          </ul>

          <h3>Your 3-touch revival</h3>
          <div className="result-touches">
            {result.touches.map((touch, i) => (
              <div className="result-touch" key={touch.day}>
                <button className="link-btn copy-btn" onClick={() => copy(touch.message, i)}>
                  {copied === i ? "Copied" : "Copy"}
                </button>
                <span className="mono">{touch.day} · {touch.channel}</span>
                <p className="msg">{touch.message}</p>
                <p className="why">{touch.why}</p>
              </div>
            ))}
          </div>

          <h3>Re-entry asset</h3>
          <div className="asset">
            <div className="asset-card">
              <b>{result.reentryAsset.title}</b>
              <p style={{ color: "var(--muted)", marginTop: 4 }}>{result.reentryAsset.description}</p>
              <ul>{result.reentryAsset.outline.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
          </div>

          <h3>If they push back</h3>
          <div className="objections">
            {result.objections.map((o) => (
              <div className="objection-card" key={o.objection}>
                <span className="obj">“{o.objection}”</span>
                <p>{o.reply}</p>
              </div>
            ))}
          </div>

          <div className="result-cta">
            <a className="btn btn-primary" href={foundingUrl}>Get full revival · $49 once</a>
            <p className="microcopy">Regular $97 · 14-day money-back guarantee · Checkout is name + email + pay. Sign-in comes after, by magic link.</p>
          </div>

          <p className="manual-note">
            Manual send only. Edit in your voice, send from your own account, one lead at a time. That is what keeps it human and keeps your account safe.
          </p>
        </div>
      ) : null}
    </div>
  );
}
