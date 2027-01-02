"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ScoreRing from "./ScoreRing";
import { deterministicDiagnosis, SAMPLES } from "@/lib/deterministic";
import { loadSession, signIn, googleUrl, authErrorMessage } from "@/lib/auth-client";
import { TERMS_VERSION, TERMS_ACCEPT_KEY } from "@/lib/terms";
import { extractFileText } from "@/lib/file-extract";
import type { Diagnosis, DiagnoseResponse } from "@/lib/types";

const MAX = 12_000;
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const staticExport = process.env.NEXT_PUBLIC_STATIC_EXPORT === "1";
const foundingUrl = process.env.NEXT_PUBLIC_FOUNDING_URL || "/login";
const trialUrl = "/login?tab=up&next=trial";

const EXTRA_OBJECTIONS = [
  {
    objection: "I am busy right now",
    reply: "No problem. I will keep it short. Want me to send the 3-line version here, so you can read it when you have a minute?",
  },
  {
    objection: "We already hired someone",
    reply: "Good to know, thank you for telling me. If it does not work out, I am here. Want me to check back in a month, or leave it with you?",
  },
  {
    objection: "Send more info",
    reply: "Of course. So I send the right thing: is price, timing, or how it works the main question for you?",
  },
  {
    objection: "No reply again",
    reply: "I will close this on my side so I stop bothering you. If the timing changes, just reply here and we pick it up.",
  },
];

type SharedResult = { score: number; verdict: string; message: string };

function encodeShare(data: SharedResult): string {
  const json = JSON.stringify({ s: data.score, v: data.verdict, m: data.message });
  const b64 = btoa(unescape(encodeURIComponent(json)));
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeShare(raw: string): SharedResult | null {
  try {
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(escape(atob(b64)));
    const parsed = JSON.parse(json) as { s?: unknown; v?: unknown; m?: unknown };
    const score = Number(parsed.s);
    if (!Number.isFinite(score) || score < 0 || score > 100) return null;
    const verdict = String(parsed.v || "").slice(0, 200);
    const message = String(parsed.m || "").slice(0, 600);
    if (!verdict && !message) return null;
    return { score: Math.round(score), verdict, message };
  } catch {
    return null;
  }
}

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function resultText(result: Diagnosis): string {
  const lines = [
    "Thawlo result",
    "",
    `Reply chance: ${result.score} / 100`,
    `Verdict: ${result.verdict}`,
    `Why they stopped replying: ${result.stallReason}`,
    "",
    "What we saw in the chat:",
    ...result.evidence.map((e) => `- ${e}`),
    "",
    "Your follow-up messages:",
    ...result.touches.flatMap((t) => ["", `${t.day} · ${t.channel}`, t.message, `Why: ${t.why}`]),
    "",
    `Helpful note: ${result.reentryAsset.title}`,
    result.reentryAsset.description,
    ...result.reentryAsset.outline.map((o) => `- ${o}`),
  ];
  if (result.objections.length) {
    lines.push("", "If they push back:");
    for (const o of result.objections) lines.push("", `"${o.objection}"`, o.reply);
  }
  lines.push("", "You send every message yourself. Change it into your own words.");
  return lines.join("\n");
}

function icsDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}

function icsEscape(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

function reminderIcs(result: Diagnosis): string {
  const now = new Date();
  const events = [3, 8].map((day, i) => {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, 9, 0, 0);
    const end = new Date(start.getTime() + 30 * 60_000);
    const touch = result.touches[i + 1] || result.touches[result.touches.length - 1];
    return [
      "BEGIN:VEVENT",
      `UID:thawlo-day${day}-${now.getTime()}@thawlo`,
      `DTSTAMP:${icsDate(now)}`,
      `DTSTART:${icsDate(start)}`,
      `DTEND:${icsDate(end)}`,
      `SUMMARY:${icsEscape(`Thawlo: send follow-up ${i + 2} (day ${day})`)}`,
      `DESCRIPTION:${icsEscape(touch ? touch.message : "Send your next follow-up message.")}`,
      "END:VEVENT",
    ].join("\r\n");
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Thawlo//Follow-up reminders//EN", ...events, "END:VCALENDAR"].join("\r\n");
}

/** Next Tue-Thu 9-11am local slot. Warm + recent = sooner; cold/old = wait for a clean weekday morning. */
function bestSendTime(result: Diagnosis): { label: string; why: string } {
  const now = new Date();
  const days = result.signals.daysSilent;
  const urgent = result.score >= 65 && (days === null || days <= 14);
  for (let add = 0; add < 8; add++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add, 9, 30, 0);
    const dow = d.getDay(); // 2 Tue, 3 Wed, 4 Thu
    if (dow < 2 || dow > 4) continue;
    if (add === 0 && now.getHours() >= 11 && !urgent) continue;
    if (add === 0 && now.getHours() >= 17) continue;
    const dayName = d.toLocaleDateString(undefined, { weekday: "long" });
    const when = add === 0 ? `Today (${dayName})` : add === 1 ? `Tomorrow (${dayName})` : dayName;
    return {
      label: `${when}, 9-11am your time`,
      why: urgent
        ? "This one is still warm. Do not wait for a perfect day. A clean weekday morning is soon enough."
        : "Tuesday to Thursday mornings get read. Mondays are buried, Fridays get left for next week. Send once, then wait.",
    };
  }
  return { label: "Tuesday to Thursday, 9-11am your time", why: "Weekday mornings get read. Send once, then wait." };
}

function avgSentenceWords(text: string): number {
  const sentences = text.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  if (!sentences.length) return 0;
  const words = sentences.reduce((n, s) => n + s.split(/\s+/).filter(Boolean).length, 0);
  return words / sentences.length;
}

function voiceMatch(voice: string, result: Diagnosis): number | null {
  if (voice.trim().length < 20) return null;
  const messages = result.touches.map((t) => t.message).join(" ");
  const voiceAvg = avgSentenceWords(voice);
  const msgAvg = avgSentenceWords(messages);
  if (!voiceAvg || !msgAvg) return null;
  const lengthScore = Math.max(0, 100 - Math.abs(voiceAvg - msgAvg) * 8);
  const words = (t: string) =>
    new Set(t.toLowerCase().replace(/[^a-z0-9\s']/g, " ").split(/\s+/).filter((w) => w.length > 3));
  const voiceWords = words(voice);
  const msgWords = words(messages);
  const overlap = voiceWords.size
    ? ([...voiceWords].filter((w) => msgWords.has(w)).length / voiceWords.size) * 100
    : 0;
  return Math.round(Math.min(100, Math.max(5, lengthScore * 0.6 + Math.min(100, overlap * 2.5) * 0.4)));
}

function riskWarning(result: Diagnosis): { title: string; body: string } | null {
  const days = result.signals.daysSilent;
  if (result.score < 30 || (days !== null && days > 60)) {
    return {
      title: "Honest warning: do not chase this one",
      body: `Reply chance is ${result.score} out of 100${days !== null && days > 60 ? ` and it has been silent for about ${days} days` : ""}. Send one short message if you want closure, then let go. More messages will not fix this, and your time is worth more on a warmer client.`,
    };
  }
  if (result.signals.unansweredQuestion) {
    return {
      title: "Careful: a question is still open",
      body: "Someone asked a question and never got an answer. Answer that first, in one short line. Do not pitch again until the open question is closed.",
    };
  }
  if (result.signals.priceMentioned && result.score < 50) {
    return {
      title: "Careful: price is in the chat",
      body: "Price came up and then silence. Do not drop the price in your first message back. Give a reason to reply first. Talk money only after they answer.",
    };
  }
  return null;
}

export default function Demo({
  trialOn = true,
  freeCheckOn = true,
  popupOn = true,
  popupTitle = "",
  popupText = "",
  popupCta = "",
  popupDelaySec = 45,
}: {
  trialOn?: boolean;
  freeCheckOn?: boolean;
  /** Exit popup controls from site_settings (popup_* keys). Empty copy = built-in defaults. */
  popupOn?: boolean;
  popupTitle?: string;
  popupText?: string;
  popupCta?: string;
  popupDelaySec?: number;
}) {
  const [thread, setThread] = useState("");
  const [offer, setOffer] = useState("");
  const [voice, setVoice] = useState("");
  const [details, setDetails] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [runError, setRunError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DiagnoseResponse | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginEmail, setLoginEmail] = useState(""); const [loginPass, setLoginPass] = useState("");
  const [loginErr, setLoginErr] = useState(""); const [loginBusy, setLoginBusy] = useState(false);
  const [termsOk, setTermsOk] = useState(false);
  const [shared, setShared] = useState<SharedResult | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [stickyDismissed, setStickyDismissed] = useState(false);
  const [fileName, setFileName] = useState("");
  const [dragging, setDragging] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<Diagnosis | null>(null);
  const mountedAt = useRef(Date.now());

  useEffect(() => {
    if (!turnstileSiteKey || staticExport) return;
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
    script.async = true;
    document.body.appendChild(script);
    return () => { script.remove(); };
  }, []);

  // Shared result link: #share=... shows a banner card, nothing is sent anywhere.
  useEffect(() => {
    const match = window.location.hash.match(/share=([A-Za-z0-9\-_]+)/);
    if (match) setShared(decodeShare(match[1]));
  }, []);

  // Exit intent: once per session, only after a result or popupDelaySec
  // seconds on the page (default 45). popup_on=off disables it entirely.
  useEffect(() => {
    if (!popupOn) return;
    const delayMs = Math.min(600, Math.max(0, popupDelaySec)) * 1000;
    const onLeave = (e: MouseEvent) => {
      if (e.clientY > 0) return;
      const ready = Boolean(resultRef.current) || Date.now() - mountedAt.current >= delayMs;
      if (!ready) return;
      try {
        if (sessionStorage.getItem("thawlo-exit-shown")) return;
        sessionStorage.setItem("thawlo-exit-shown", "1");
      } catch { /* storage unavailable: still show once this mount */ }
      setExitOpen(true);
    };
    document.addEventListener("mouseleave", onLeave);
    return () => document.removeEventListener("mouseleave", onLeave);
  }, [popupOn, popupDelaySec]);

  useEffect(() => {
    if (!exitOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setExitOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [exitOpen]);

  async function onFile(file: File | undefined) {
    setError(null);
    if (!file) return;
    try {
      const text = await extractFileText(file);
      setThread(text.slice(-MAX));
      setFileName(file.name);
      setError(null);
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      setError(code === "too-large"
        ? "File is too big. TXT/MD up to 200KB, PDF/DOCX up to 5MB."
        : code === "no-text"
          ? "No readable text in that file. Scanned PDFs need OCR first. Paste the text instead."
          : code === "unsupported"
            ? "Use a .txt, .md, .pdf or .docx file, please."
            : "Could not read that file. Paste the thread instead.");
    }
  }

  async function run(text: string, offerOverride?: string) {
    const value = text.trim();
    if (value.length < 40) {
      setError("Paste a bit more of the chat first, or tap a sample below.");
      return;
    }
    const id = ++runIdRef.current;
    const started = Date.now();
    const MIN_MS = 2600; // user sees real work; never fake a longer wait
    setBusy(true);
    setError(null);
    setRunError(null);
    setData(null);
    setElapsed(0);
    setChecked({});
    setShareCopied(false);
    const tick = setInterval(() => setElapsed(Date.now() - started), 100);
    const waitMin = async () => {
      while (Date.now() - started < MIN_MS && runIdRef.current === id) {
        await new Promise((r) => setTimeout(r, 90));
      }
    };
    const done = () => { clearInterval(tick); if (runIdRef.current === id) setBusy(false); };
    const show = async (payload: DiagnoseResponse) => {
      await waitMin();
      if (runIdRef.current !== id) return;
      setData(payload);
      done();
      setTimeout(() => document.getElementById("demo-result")?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 80);
    };
    if (staticExport) {
      await show({
        status: "complete", source: "deterministic", cached: false, engine: "deterministic",
        notice: "Demo mode: instant answer in your browser. The full AI answer runs on the live site.",
        result: deterministicDiagnosis(value.slice(-MAX)),
      });
      return;
    }
    try {
      const tokenInput = document.querySelector<HTMLInputElement>('input[name="cf-turnstile-response"]');
      const session = loadSession();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const res = await fetch("/api/diagnose", {
        method: "POST",
        signal: ctrl.signal,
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
      if (runIdRef.current !== id) return;
      if (!json) throw new Error("bad response");
      if ((json as any).loginRequired) { done(); setLoginOpen(true); return; }
      if (!json.result) {
        const instant = deterministicDiagnosis(value.slice(-MAX));
        await show({
          status: "complete", source: "deterministic", cached: false, gated: true, engine: "deterministic",
          notice: json.error || "Your answer is below. Sign in for the full version.",
          result: { ...instant, touches: instant.touches.slice(0, 1), objections: [] },
        });
        return;
      }
      await show(json);
    } catch (e) {
      if (runIdRef.current !== id) return;
      done();
      if (e instanceof DOMException && e.name === "AbortError") return; // cancel sets its own note
      setRunError("That check did not finish. Your chat is still here. Try again, or see the instant answer.");
    }
  }

  function cancelRun() {
    runIdRef.current += 1;
    abortRef.current?.abort();
    setBusy(false);
    setRunError("Cancelled. Your chat is still here. Run it again when ready.");
  }

  function instantAnswer() {
    setRunError(null);
    setData({
      status: "complete", source: "deterministic", cached: false, engine: "deterministic",
      notice: "Instant answer, made in your browser. Nothing was sent anywhere.",
      result: deterministicDiagnosis(thread.trim().slice(-MAX)),
    });
  }

  async function copy(text: string, index: number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(index);
      setTimeout(() => setCopied(null), 1600);
    } catch { /* clipboard unavailable */ }
  }

  const result = data?.result;
  resultRef.current = result ?? null;
  const gated = Boolean(data?.gated);
  const sendTime = useMemo(() => (result ? bestSendTime(result) : null), [result]);
  const match = useMemo(() => (result ? voiceMatch(voice, result) : null), [result, voice]);
  const risk = useMemo(() => (result ? riskWarning(result) : null), [result]);

  async function shareResult() {
    if (!result) return;
    const encoded = encodeShare({
      score: result.score,
      verdict: result.verdict,
      message: result.touches[0]?.message || "",
    });
    const url = `${window.location.origin}${window.location.pathname}#share=${encoded}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      window.location.hash = `share=${encoded}`;
    }
  }

  const plan = result
    ? [
        { day: "Today", task: `Send message 1 (${sendTime?.label.toLowerCase() || "weekday morning"}). Change it into your own words first.` },
        { day: "Day 1-2", task: "Wait. Do not send again. One message at a time." },
        { day: "Day 3", task: gated ? "Send message 2 with the helpful note." : "Send message 2 with the helpful note they can share." },
        { day: "Day 5", task: "No reply yet? Do nothing. Prepare your answer for \"too much\" or \"later\"." },
        { day: "Day 7", task: "Check the chat once. If they replied, answer within the hour and offer one small next step." },
        { day: "Day 8", task: "Still silent? Send message 3. Give them an easy way to say no. Then let go." },
      ]
    : [];

  return (
    <div className="panel demo-panel" id="demo-panel">
      {shared && (
        <div className="shared-banner" role="status">
          <button type="button" className="link-btn shared-close no-print" aria-label="Close shared result"
            onClick={() => setShared(null)}>Close</button>
          <span className="mono">Shared Thawlo result</span>
          <p className="shared-score"><b>{shared.score} / 100</b> reply chance</p>
          {shared.verdict && <p>{shared.verdict}</p>}
          {shared.message && <p className="shared-msg">“{shared.message}”</p>}
          <p className="microcopy">Someone shared this result with you. Paste your own silent chat below to get yours.</p>
        </div>
      )}

      <div className="sample-row" role="group" aria-label="Sample threads">
        <span className="mono">Try a sample</span>
        {SAMPLES.map((s) => (
          <button key={s.id} type="button" className="sample-chip" disabled={busy}
            onClick={() => { setThread(s.thread); setOffer(s.offer); void run(s.thread, s.offer); }}>
            {s.label}
          </button>
        ))}
      </div>

      <div className={`composer${dragging ? " dragging" : ""}${thread.trim().length >= 40 ? " ready" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void onFile(e.dataTransfer.files?.[0]); }}>
      <div className="composer-head">
        <label className="composer-label" htmlFor="thread"><span className="step-badge">1</span> Paste the silent chat</label>
        <span className="privacy-pill"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2"/></svg> Private · only for this answer</span>
      </div>
      <textarea id="thread" className="composer-input" value={thread} maxLength={MAX}
        onChange={(e) => { setThread(e.target.value); if (fileName) setFileName(""); }}
        placeholder={"Sarah: Sounds good, let me check with my partner.\nYou: Of course, sending the summary now.\nSeen · 21 days ago"}
        aria-label="Paste the chat where your client stopped replying" />
      {dragging && <div className="composer-drop">Drop your chat file here</div>}
      {fileName && (
        <div className="file-chip"><span className="file-chip-icon">✓</span><span className="file-chip-name">{fileName}</span>
          <button type="button" aria-label="Remove uploaded file" onClick={() => { setFileName(""); setThread(""); }}>×</button></div>
      )}
      <div className="composer-bar">
      <div className="demo-tools">
        <button type="button" className="demo-tool-btn" onClick={() => fileRef.current?.click()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4L8 8M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span>Upload chat file<small>TXT · MD · PDF · DOCX</small></span>
        </button>
        <input ref={fileRef} type="file" accept=".txt,.md,.pdf,.docx,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden
          onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" className="demo-tool-btn" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1M7.7 16.3l-2.1 2.1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <span>{showMore ? "Less info" : "More info"}<small>{showMore ? "Hide extra fields" : "Offer · voice · details"}</small></span><span className={`tool-chevron${showMore ? " open" : ""}`}>⌄</span>
        </button>
      </div>

      <span className="composer-count">{thread.trim().length >= 40 ? <b>Ready</b> : null}{thread.length.toLocaleString()} / {MAX.toLocaleString()}</span>
      </div>
      </div>

      {showMore && (
        <div className="demo-more">
          <div className="more-head"><span className="step-badge alt">2</span><div><b>Make the answer yours</b><small>All optional. More context, sharper messages.</small></div><span className="optional-pill">Optional</span></div>
          <label className="more-field"><span>Your offer + price</span>
            <input value={offer} maxLength={500} onChange={(e) => setOffer(e.target.value)}
              placeholder="90-day coaching system, $1,500" />
          </label>
          <label className="more-field"><span>Your voice <small>2-3 messages you normally send</small></span>
            <textarea value={voice} maxLength={2000} rows={3} onChange={(e) => setVoice(e.target.value)}
              placeholder="Paste your usual messages. Thawlo matches your tone." />
          </label>
          <label className="more-field wide"><span>Anything else? <small>How you met, what they cared about, deadline</small></span>
            <textarea value={details} maxLength={1000} rows={2} onChange={(e) => setDetails(e.target.value)}
              placeholder="Add any detail that matters…" />
          </label>
        </div>
      )}

      {turnstileSiteKey && !staticExport ? (
        <div className="cf-turnstile" data-sitekey={turnstileSiteKey} style={{ marginBottom: 16 }} />
      ) : null}

      <div className="demo-actions">
        <button className="btn btn-primary" onClick={() => run(thread)} disabled={busy}>
          {busy ? "Reading your chat…" : "Why did they stop replying?"}
        </button>
      </div>
      <p className="microcopy">
        {freeCheckOn
          ? "1 full check free · No sign-up · Then sign in for trial or plan · You send every message yourself."
          : "Free check is paused right now · Sign in to run a check · You send every message yourself."}
      </p>
      {error ? <p className="demo-error" role="alert">{error}</p> : null}

      {busy && (
        <div className="processing-card" role="status" aria-live="polite" aria-label="Checking your silent chat">
          <div className="processing-head">
            <span className="processing-pulse" aria-hidden="true" />
            <div>
              <b>Checking your silent chat</b>
              <small>{(elapsed / 1000).toFixed(1)}s · reading only what you pasted</small>
            </div>
            <button type="button" className="link-btn processing-cancel" onClick={cancelRun}>Cancel</button>
          </div>
          <div className="processing-bar" aria-hidden="true">
            <span style={{ width: `${Math.min(92, 8 + (elapsed / 2600) * 84)}%` }} />
          </div>
          <ol className="processing-steps">
            {["Reading the chat", "Finding where it went silent", "Checking reply chance", "Writing your follow-ups"].map((label, i) => {
              const step = elapsed < 700 ? 0 : elapsed < 1400 ? 1 : elapsed < 2100 ? 2 : 3;
              return (
                <li key={label} className={i < step ? "done" : i === step ? "active" : ""}>
                  <span className="processing-dot" aria-hidden="true">{i < step ? "✓" : i + 1}</span>{label}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {!busy && runError && (
        <div className="processing-card run-error" role="alert">
          <b>Check did not finish</b>
          <p>{runError}</p>
          <div className="run-error-actions">
            <button type="button" className="btn btn-primary btn-pill" onClick={() => run(thread)}>Try again</button>
            <button type="button" className="btn btn-ghost btn-pill" onClick={instantAnswer}>See instant answer</button>
          </div>
        </div>
      )}

      {loginOpen && (
        <div className="login-pop-back" role="dialog" aria-modal="true" aria-label="Sign in">
          <div className="login-pop">
            <button type="button" className="login-pop-x" aria-label="Close" onClick={() => setLoginOpen(false)}>✕</button>
            <span className="login-pop-icon">✦</span>
            <h3>Free check used</h3><p>Sign in. 7-day trial, no card. Or $9.99/mo · $49 once.</p>
            <a className="btn btn-ghost login-pop-google" href={googleUrl()} aria-disabled={!termsOk} onClick={(e)=>{if(!termsOk){e.preventDefault();setLoginErr("Please accept the Terms to continue.");}else{try{localStorage.setItem(TERMS_ACCEPT_KEY,JSON.stringify({version:TERMS_VERSION,at:new Date().toISOString(),source:"login-popup"}));}catch{}}}}>Continue with Google</a>
            <label>Email<input value={loginEmail} onChange={e=>setLoginEmail(e.target.value)} type="email" autoComplete="email" /></label>
            <label>Password<input value={loginPass} onChange={e=>setLoginPass(e.target.value)} type="password" autoComplete="current-password" /></label>
            <label style={{flexDirection:"row",alignItems:"flex-start",gap:10,fontWeight:500,lineHeight:1.45}}><input type="checkbox" checked={termsOk} onChange={e=>setTermsOk(e.target.checked)} required style={{marginTop:3,width:18,height:18,flexShrink:0}} /><span>I accept the <a href="/terms" target="_blank" rel="noreferrer">Terms</a>, including what "lifetime" means for founding.</span></label>
            {loginErr && <p className="demo-error">{loginErr}</p>}
            <button type="button" className="btn btn-primary" disabled={loginBusy||!termsOk} onClick={async()=>{if(!termsOk){setLoginErr("Please accept the Terms to continue.");return;}setLoginBusy(true);setLoginErr("");try{await signIn(loginEmail.trim(),loginPass);try{const t=loadSession()?.access_token;if(t)await fetch("/api/terms-accept",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${t}`},body:JSON.stringify({termsAccepted:true,termsVersion:TERMS_VERSION,source:"login-popup"})});}catch{}setLoginOpen(false);run(thread);}catch(e){setLoginErr(authErrorMessage(e));}finally{setLoginBusy(false);}}}>{loginBusy?"Signing in…":"Sign in and continue"}</button>
            <small>New here? <a href="/login?tab=up&next=trial">Start 7-day free trial</a></small>
          </div>
        </div>
      )}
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
              <p className="brain-label">
                {data?.source === "llm" && data?.category
                  ? `Category ${data.category} brain${data.provider ? ` · ${data.provider}` : ""}`
                  : "Thawlo check"}
                {data?.revivalId ? " · Saved in your account" : ""}
              </p>
              <p className="score-meaning">
                {result.score >= 70
                  ? "Reply chance is strong. Send this week, while it is still warm."
                  : result.score >= 45
                    ? "Silent, not lost. These 3 messages are worth sending."
                    : result.score >= 25
                      ? "Low chance. Send once or twice, then let go."
                      : "Very low chance. One kind message at most, then put your time into warmer clients."}
              </p>
            </div>
          </div>

          <ul className="evidence">{result.evidence.map((line) => <li key={line}>{line}</li>)}</ul>

          <div className="result-actions no-print" role="group" aria-label="Save or share this result">
            <button type="button" className="result-action"
              onClick={() => downloadFile("thawlo-result.txt", resultText(result), "text/plain;charset=utf-8")}>
              Download result (.txt)
            </button>
            <button type="button" className="result-action" onClick={() => window.print()}>
              Print / save PDF
            </button>
            <button type="button" className="result-action" onClick={() => void shareResult()}>
              {shareCopied ? "Link copied" : "Share result link"}
            </button>
            <button type="button" className="result-action"
              onClick={() => downloadFile("thawlo-follow-up-reminders.ics", reminderIcs(result), "text/calendar;charset=utf-8")}>
              Follow-up reminders (.ics)
            </button>
          </div>
          <p className="microcopy no-print">Reminders land on day 3 and day 8 at 9am your time. The share link holds only the score, verdict and first message.</p>

          {risk && (
            <div className="risk-card" role="alert">
              <span className="mono">Risk warning</span>
              <p><b>{risk.title}.</b> {risk.body}</p>
            </div>
          )}

          <div className="insight-grid">
            <div className="insight-card">
              <span className="mono c-amber">Best send time</span>
              <p className="insight-big">{sendTime?.label}</p>
              <p>{sendTime?.why}</p>
            </div>
            <div className="insight-card">
              <span className="mono c-ice">Voice match</span>
              {match !== null ? (
                <>
                  <p className="insight-big">{match}% like you</p>
                  <p>Checked against your voice sample: sentence length and the words you use. Still read it once and make it yours before you send.</p>
                </>
              ) : (
                <>
                  <p className="insight-big">Not checked yet</p>
                  <p>Add 2-3 messages you normally send. Thawlo will check how close these messages sound to you.</p>
                  <button type="button" className="link-btn no-print" onClick={() => setShowMore(true)}>
                    Add my voice sample
                  </button>
                </>
              )}
            </div>
          </div>

          <h3>{gated ? "Send this message today" : "Your 3 follow-up messages"}</h3>
          <div className="result-touches">
            {result.touches.map((touch, i) => (
              <div className="result-touch" key={touch.day}>
                <button className="link-btn copy-btn no-print" onClick={() => copy(touch.message, i)}>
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
                <p className="microcopy">
                  {trialOn
                    ? "Get all of it with the 7-day free trial. No card."
                    : "Get all of it with founding lifetime, $49 once."}
                </p>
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
                {result.objections.map((o, i) => (
                  <div className="objection-card" key={o.objection}>
                    <button className="link-btn copy-btn no-print" onClick={() => copy(o.reply, 50 + i)}>
                      {copied === 50 + i ? "Copied" : "Copy"}
                    </button>
                    <span className="obj">“{o.objection}”</span><p>{o.reply}</p>
                  </div>
                ))}
              </div>
            </>
          )}

          <h3>More answers, ready to copy</h3>
          <div className="objections">
            {EXTRA_OBJECTIONS.map((o, i) => (
              <div className="objection-card" key={o.objection}>
                <button className="link-btn copy-btn no-print" onClick={() => copy(o.reply, 100 + i)}>
                  {copied === 100 + i ? "Copied" : "Copy"}
                </button>
                <span className="obj">“{o.objection}”</span><p>{o.reply}</p>
              </div>
            ))}
          </div>

          <h3>Your next 7 days</h3>
          <ol className="plan-list">
            {plan.map((item, i) => (
              <li key={item.day} className={checked[i] ? "done" : ""}>
                <label>
                  <input type="checkbox" checked={Boolean(checked[i])}
                    onChange={(e) => setChecked((c) => ({ ...c, [i]: e.target.checked }))} />
                  <span><b>{item.day}:</b> {item.task}</span>
                </label>
              </li>
            ))}
          </ol>
          <p className="microcopy no-print">Tick each step as you do it. This list lives on this page only.</p>

          <div className="result-cta no-print">
            {trialOn ? (
              <>
                <p className="result-cta-title">Bring this client back. Then 4 more, free.</p>
                <a className="btn btn-primary" href={trialUrl}>Start 7-day free trial · no card</a>
                <a className="btn btn-ghost" href={foundingUrl} style={{ width: "100%", marginTop: 10 }}>
                  Or founding lifetime · $49 once
                </a>
                <p className="microcopy">Trial: bring back 5 clients in 7 days · Founding: 10 a day, 100 a month · Money back in 7 days if you are not happy</p>
              </>
            ) : (
              <>
                <p className="result-cta-title">Bring this client back. Then the next ones too.</p>
                <a className="btn btn-primary" href={foundingUrl}>Get founding lifetime · $49 once</a>
                <p className="microcopy">Founding: 10 a day, 100 a month, for as long as Thawlo runs · Money back in 7 days if you are not happy</p>
              </>
            )}
          </div>
          <p className="manual-note">You send it yourself. Change it into your own words. One client at a time.</p>
        </div>
      ) : null}

      {result && !stickyDismissed && (
        <div className="sticky-trial no-print" role="region" aria-label="Next step">
          <p><b>{result.score}/100</b> reply chance. {trialOn ? "Bring back 4 more, free." : "Keep going with founding."}</p>
          {trialOn ? (
            <a className="btn btn-primary btn-pill" href={trialUrl}>Start free trial</a>
          ) : (
            <a className="btn btn-primary btn-pill" href={foundingUrl}>Get founding · $49</a>
          )}
          <button type="button" className="sticky-close" aria-label="Dismiss"
            onClick={() => setStickyDismissed(true)}>×</button>
        </div>
      )}

      {popupOn && exitOpen && (
        <div className="exit-backdrop no-print" role="presentation" onClick={() => setExitOpen(false)}>
          <div className="exit-modal" role="dialog" aria-modal="true" aria-labelledby="exit-title"
            onClick={(e) => e.stopPropagation()}>
            <button type="button" className="sticky-close exit-close" aria-label="Close"
              onClick={() => setExitOpen(false)}>×</button>
            <span className="mono c-amber">Before you go</span>
            <h3 id="exit-title">
              {popupTitle || (trialOn ? "That silent client is still waiting." : "One reply can pay for founding.")}
            </h3>
            <p>
              {popupText || (trialOn
                ? "Start the 7-day free trial. Bring back 5 silent clients. No card. You send every message yourself."
                : "Founding is $49 once, for as long as Thawlo runs. Money back in 7 days if you are not happy.")}
            </p>
            {trialOn ? (
              <a className="btn btn-primary" href={trialUrl}>{popupCta || "Start 7-day free trial · no card"}</a>
            ) : (
              <a className="btn btn-primary" href={foundingUrl}>{popupCta || "Get founding · $49 once"}</a>
            )}
            <button type="button" className="link-btn" onClick={() => setExitOpen(false)}>
              No thanks, I will let them stay silent
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
