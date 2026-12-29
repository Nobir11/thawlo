"use client";

import { useEffect, useRef, useState } from "react";
import ScoreRing from "./ScoreRing";
import { deterministicDiagnosis, SAMPLES } from "@/lib/deterministic";
import { loadSession } from "@/lib/auth-client";
import type { DiagnoseResponse } from "@/lib/types";

const MAX = 12_000;
const MAX_FILE = 200_000;
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const staticExport = process.env.NEXT_PUBLIC_STATIC_EXPORT === "1";
const foundingUrl =
  process.env.NEXT_PUBLIC_FOUNDING_URL || "mailto:nobir.contact@gmail.com?subject=Thawlo%20founding%20access";

export default function Demo() {
  const [thread, setThread] = useState("");
  const [offer, setOffer] = useState("");
  const [voice, setVoice] = useState("");
  const [details, setDetails] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DiagnoseResponse | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!turnstileSiteKey || staticExport) return;
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
    script.async = true;
    document.body.appendChild(script);
    return () => { script.remove(); };
  }, []);

  function onFile(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!/\.(txt|md)$/i.test(file.name) && !file.type.startsWith("text/")) {
      setError("Only .txt or .md chat files, please.");
      return;
    }
    if (file.size > MAX_FILE) {
      setError("File is too big (over 200KB). Paste the main part instead.");
      return;
    }
    file.text().then((text) => {
      setThread(text.slice(-MAX));
      setError(null);
    }).catch(() => setError("Could not read that file. Paste the thread instead."));
  }

  async function run(text: string, offerOverride?: string) {
    const value = text.trim();
    if (value.length < 40) {
      setError("Paste a bit more of the chat first, or tap a sample below.");
      return;
    }
    setBusy(true);
    setError(null);
    if (staticExport) {
      setData({
        status: "complete", source: "deterministic", cached: false,
        notice: "Demo mode: instant answer in your browser. The full AI answer runs on the live site.",
        result: deterministicDiagnosis(value.slice(-MAX)),
      });
      setBusy(false);
      return;
    }
    try {
      const tokenInput = document.querySelector<HTMLInputElement>('input[name="cf-turnstile-response"]');
      const session = loadSession();
      const res = await fetch("/api/diagnose", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          thread: value,
          offer: offerOverride ?? offer,
          voice, details,
          turnstileToken: tokenInput?.value,
        }),
      });
      const json = (await res.json().catch(() => null)) as (DiagnoseResponse & { error?: string }) | null;
      if (!json) throw new Error("bad response");
      if (!json.result) {
        // Never a dead end: show instant result even if the API refused.
        setData({
          status: "complete", source: "deterministic", cached: false, gated: true,
          notice: json.error || "Your answer is below. Sign in for the full version.",
          result: { ...deterministicDiagnosis(value.slice(-MAX)), touches: deterministicDiagnosis(value.slice(-MAX)).touches.slice(0, 1), objections: [] },
        });
        return;
      }
      setData(json);
      setTimeout(() => document.getElementById("demo-result")?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 80);
    } catch {
      setData({
        status: "complete", source: "deterministic", cached: false,
        notice: "Instant answer, made in your browser. Nothing was sent anywhere.",
        result: deterministicDiagnosis(value.slice(-MAX)),
      });
    } finally { setBusy(false); }
  }

  async function copy(text: string, index: number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(index);
      setTimeout(() => setCopied(null), 1600);
    } catch { /* clipboard unavailable */ }
  }

  const result = data?.result;
  const gated = Boolean(data?.gated);

  return (
    <div className="panel demo-panel" id="demo-panel">
      <div className="sample-row" role="group" aria-label="Sample threads">
        <span className="mono">Try a sample</span>
        {SAMPLES.map((s) => (
          <button key={s.id} type="button" className="sample-chip" disabled={busy}
            onClick={() => { setThread(s.thread); setOffer(s.offer); void run(s.thread, s.offer); }}>
            {s.label}
          </button>
        ))}
      </div>

      <label className="mono demo-label" htmlFor="thread">1 · Paste the chat where they stopped replying</label>
      <textarea id="thread" value={thread} maxLength={MAX}
        onChange={(e) => setThread(e.target.value)}
        placeholder={"Sarah: Sounds good, let me check with my partner.\nYou: Of course, sending the summary now.\nSeen · 21 days ago"}
        aria-label="Paste the chat where your client stopped replying" />

      <div className="demo-meta">
        <p className="privacy-line"><b>Private:</b> used only for this answer. Remove names if you like.</p>
        <span className="mono char-count">{thread.length.toLocaleString()} / {MAX.toLocaleString()}</span>
      </div>

      <div className="demo-tools">
        <button type="button" className="link-btn" onClick={() => fileRef.current?.click()}>
          Upload the chat file (.txt / .md)
        </button>
        <input ref={fileRef} type="file" accept=".txt,.md,text/plain,text/markdown" hidden
          onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" className="link-btn" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
          {showMore ? "Hide extra details" : "Add your offer and voice (optional, better answer)"}
        </button>
      </div>

      {showMore && (
        <div className="demo-more">
          <label>2 · Your offer and price
            <input value={offer} maxLength={500} onChange={(e) => setOffer(e.target.value)}
              placeholder="90-day coaching system, $1,500" />
          </label>
          <label>3 · Your voice sample (optional)
            <textarea value={voice} maxLength={2000} rows={3} onChange={(e) => setVoice(e.target.value)}
              placeholder="Paste 2-3 messages you normally send. Thawlo matches your tone." />
          </label>
          <label>4 · Anything else? (optional)
            <textarea value={details} maxLength={1000} rows={2} onChange={(e) => setDetails(e.target.value)}
              placeholder="How did you meet? What did they care about? Any deadline?" />
          </label>
        </div>
      )}

      {turnstileSiteKey && !staticExport ? (
        <div className="cf-turnstile" data-sitekey={turnstileSiteKey} style={{ marginBottom: 16 }} />
      ) : null}

      <div className="demo-actions">
        <button className="btn btn-primary" onClick={() => run(thread)} disabled={busy}>
          {busy ? "Reading your chat…" : "Why did they stop replying? →"}
        </button>
      </div>
      <p className="microcopy">1 full check free today · No sign-up · You send every message yourself.</p>
      {error ? <p className="demo-error" role="alert">{error}</p> : null}

      {result ? (
        <div className="result" id="demo-result" aria-live="polite">
          {data?.notice ? (
            <div className="notice" role="status"><span className="mono">{gated ? "Free check used" : "Note"}</span>{data.notice}</div>
          ) : null}
          <div className="result-top">
            <ScoreRing score={result.score} size={104} />
            <div>
              <p className="verdict">{result.verdict}</p>
              <p className="stall"><b>Why they stopped replying:</b> {result.stallReason}</p>
              <p className="mono" style={{ color: "var(--muted)", marginTop: 10 }}>
                {data?.source === "llm" ? "Full AI answer" : "Instant answer"}
                {data?.revivalId ? " · Saved in your account" : ""}
              </p>
            </div>
          </div>

          <ul className="evidence">{result.evidence.map((line) => <li key={line}>{line}</li>)}</ul>

          <h3>{gated ? "Send this message today" : "Your 3 follow-up messages"}</h3>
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
            {gated && (
              <div className="locked-touches">
                <p><b>Message 2 (day 3)</b> and <b>message 3 (day 8)</b> are ready. So is the helpful note, and answers for "too much" or "later".</p>
                <p className="microcopy">Get all of it with the 7-day free trial. No card.</p>
              </div>
            )}
          </div>

          {!gated && (
            <>
              <h3>Helpful note to send</h3>
              <div className="asset"><div className="asset-card">
                <b>{result.reentryAsset.title}</b>
                <p style={{ color: "var(--muted)", marginTop: 4 }}>{result.reentryAsset.description}</p>
                <ul>{result.reentryAsset.outline.map((item) => <li key={item}>{item}</li>)}</ul>
              </div></div>
              <h3>If they say "too much" or "later"</h3>
              <div className="objections">
                {result.objections.map((o) => (
                  <div className="objection-card" key={o.objection}>
                    <span className="obj">“{o.objection}”</span><p>{o.reply}</p>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="result-cta">
            <p className="result-cta-title">Bring this client back. Then 4 more, free.</p>
            <a className="btn btn-primary" href="/login?tab=up&next=trial">Start 7-day free trial · no card</a>
            <a className="btn btn-ghost" href={foundingUrl} style={{ width: "100%", marginTop: 10 }}>
              Or founding lifetime · $49 once
            </a>
            <p className="microcopy">Trial: bring back 5 clients in 7 days · Founding: 10 a day, 100 a month · Money back in 14 days if you are not happy</p>
          </div>
          <p className="manual-note">You send it yourself. Change it into your own words. One client at a time.</p>
        </div>
      ) : null}
    </div>
  );
}
