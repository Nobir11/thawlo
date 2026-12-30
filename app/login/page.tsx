"use client";
import Logo from "@/components/Logo";
import { useEffect, useState } from "react";
import {
  signIn,
  signUp,
  magicLink,
  forgotPassword,
  googleUrl,
  loadSession,
  isValidEmail,
  AuthError,
  authErrorMessage,
  FORGOT_GENERIC,
  MAGIC_GENERIC,
  SIGNUP_GENERIC,
  SIGNIN_GENERIC,
  RATE_LIMITED,
  emailLinkWaitSec,
  recordEmailLinkAttempt,
} from "@/lib/auth-client";
import { TERMS_VERSION, TERMS_ACCEPT_KEY } from "@/lib/terms";

type Help = "signin" | "signup" | "email" | null;

const MAX_FAILED_SIGNINS = 5;
const SIGNIN_LOCK_SEC = 60;

export default function LoginPage() {
  const [tab, setTab] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [help, setHelp] = useState<Help>(null);
  const [next, setNext] = useState("");
  // Honeypot: real people never see or fill this. Bots that fill every
  // field get a generic response and no API call is made.
  const [honeypot, setHoneypot] = useState("");
  const [failedSignins, setFailedSignins] = useState(0);
  const [signinLockUntil, setSigninLockUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [termsOk, setTermsOk] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setNext(q.get("next") || "");
    if (q.get("tab") === "up") setTab("up");
    if (loadSession()?.access_token) window.location.href = "/dashboard";
  }, []);

  // 1s tick so cooldown labels count down live.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const linkWaitSec = emailLinkWaitSec(now);
  const signinWaitSec = Math.max(0, Math.ceil((signinLockUntil - now) / 1000));

  function clearMessages() {
    setError("");
    setNotice("");
    setHelp(null);
  }

  function switchTab(t: "in" | "up") {
    setTab(t);
    clearMessages();
  }

  const termsRequired = tab === "up" || next === "trial";
  function rememberTerms() {
    try { localStorage.setItem(TERMS_ACCEPT_KEY, JSON.stringify({ version: TERMS_VERSION, at: new Date().toISOString(), source: next === "trial" ? "trial" : "signup" })); } catch {}
  }
  async function afterAuth(userEmail: string) {
    if (termsOk) {
      rememberTerms();
      try {
        const token = loadSession()?.access_token;
        if (token) await fetch("/api/terms-accept", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ termsAccepted: true, termsVersion: TERMS_VERSION, source: next === "trial" ? "trial" : "signup" }) });
      } catch {}
    }
    if (next === "trial") {
      try {
        await fetch("/api/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: userEmail, termsAccepted: termsOk, termsVersion: TERMS_VERSION }) });
      } catch {}
    }
    window.location.href = "/dashboard";
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();
    if (honeypot) {
      // Silent bot trap: generic words, no request, nothing revealed.
      if (tab === "up") { setNotice(SIGNUP_GENERIC); setHelp("signup"); }
      else { setError(SIGNIN_GENERIC); setHelp("signin"); }
      return;
    }
    if (termsRequired && !termsOk) { setError("Please accept the Terms to continue."); return; }
    if (!isValidEmail(email)) { setError("Enter a valid email address."); return; }
    if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
    if (tab === "in" && signinWaitSec > 0) {
      setError(`Too many tries. Wait ${signinWaitSec} seconds, then try again. Or use Continue with Google, a magic link, or Forgot password.`);
      setHelp("signin");
      return;
    }
    setBusy(true);
    try {
      if (tab === "up") {
        const s = await signUp(email.trim(), password);
        if (!s) {
          // Same generic notice for a brand-new email and for one that
          // already has an account. Never confirm which it was.
          setNotice(SIGNUP_GENERIC);
          setHelp("signup");
          setTab("in");
        } else await afterAuth(email.trim());
      } else {
        await signIn(email.trim(), password);
        await afterAuth(email.trim());
      }
    } catch (err) {
      if (err instanceof AuthError && err.kind === "already_registered") {
        setNotice(SIGNUP_GENERIC);
        setHelp("signup");
        setTab("in");
      } else if (err instanceof AuthError && err.kind === "invalid_credentials") {
        const fails = failedSignins + 1;
        if (fails >= MAX_FAILED_SIGNINS) {
          setFailedSignins(0);
          setSigninLockUntil(Date.now() + SIGNIN_LOCK_SEC * 1000);
          setError(`${SIGNIN_GENERIC} Too many tries, so password sign-in is paused for ${SIGNIN_LOCK_SEC} seconds.`);
        } else {
          setFailedSignins(fails);
          setError(SIGNIN_GENERIC);
        }
        setHelp("signin");
      } else {
        setError(authErrorMessage(err));
        if (tab === "in") setHelp("signin");
      }
    } finally { setBusy(false); }
  }

  async function sendEmailLink(kind: "magic" | "forgot") {
    clearMessages();
    if (kind === "magic" && termsRequired && !termsOk) { setError("Please accept the Terms to continue."); return; }
    if (kind === "magic" && termsOk) rememberTerms();
    const generic = kind === "forgot" ? FORGOT_GENERIC : MAGIC_GENERIC;
    if (honeypot) {
      setNotice(generic);
      setHelp("email");
      return;
    }
    if (!isValidEmail(email)) {
      setError(kind === "forgot"
        ? "Type your email first, then tap Forgot password."
        : "Type your email first, then tap magic link.");
      return;
    }
    if (linkWaitSec > 0) {
      setError(`Wait ${linkWaitSec} seconds before asking for another email link. Check your inbox and spam folder first.`);
      setHelp("email");
      return;
    }
    // Record before sending: a failed send still counts toward the cap.
    recordEmailLinkAttempt();
    setNow(Date.now());
    setBusy(true);
    try {
      if (kind === "forgot") await forgotPassword(email.trim());
      else await magicLink(email.trim());
      // Always the same generic success words, account or no account.
      setNotice(`${generic} You can ask for another link in 60 seconds.`);
      setHelp("email");
    } catch (err) {
      if (err instanceof AuthError && err.kind === "rate_limited") {
        setError(RATE_LIMITED);
        setHelp("email");
      } else if (err instanceof AuthError && err.kind === "not_configured") {
        setError(authErrorMessage(err));
      } else {
        setNotice(`${generic} You can ask for another link in 60 seconds.`);
        setHelp("email");
      }
    } finally { setBusy(false); }
  }

  const magic = () => sendEmailLink("magic");
  const forgot = () => sendEmailLink("forgot");

  return (
    <main className="auth-wrap auth-split">
      <aside className="auth-side">
        <a className="logo" href="/"><Logo size={34} />Thawlo</a>
        <h2>Client went silent?<br /><span className="frozen">Get a reply.</span></h2>
        <ul className="auth-points">
          <li><b>7-day free trial</b> · bring back 5 clients, no card</li>
          <li><b>Answer in seconds</b> · why silent, reply chance, 3 messages</li>
          <li><b>Your voice</b> · sounds like you, you send it yourself</li>
          <li><b>Saved</b> · your limit, your list, what to do next</li>
        </ul>
        <p className="microcopy">Founding $49 once, product lifetime · 10 clients a day, 100 a month · Money back in 7 days</p>
      </aside>
      <div className="auth-card">
        <h1>{tab === "in" ? "Welcome back" : "Create your account"}</h1>
        <p className="auth-sub">{next === "trial" ? "Make your account. Your 7-day free trial starts right after." : "Sign in to see your clients, trial, and plan."}</p>

        <a className="btn btn-ghost auth-google" href={googleUrl()} aria-disabled={termsRequired && !termsOk} onClick={(e) => { if (termsRequired && !termsOk) { e.preventDefault(); setError("Please accept the Terms to continue."); } else if (termsOk) rememberTerms(); }}>
          <svg className="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg> Continue with Google
        </a>
        <div className="auth-or"><span>or with email</span></div>

        <div className="auth-tabs" role="tablist">
          <button type="button" className={tab === "in" ? "on" : ""} onClick={() => switchTab("in")}>Sign in</button>
          <button type="button" className={tab === "up" ? "on" : ""} onClick={() => switchTab("up")}>Create account</button>
        </div>

        <form onSubmit={submit} className="auth-form">
          <label>Email
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required />
          </label>
          <label>Password
            <span className="pw-row">
              <input type={show ? "text" : "password"} autoComplete={tab === "up" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimum 6 characters" required />
              <button type="button" className="pw-toggle" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
            </span>
          </label>
          {/* Honeypot: hidden from people, tempting to bots. Leave empty. */}
          <span aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, overflow: "hidden", opacity: 0 }}>
            <label>Leave this field empty
              <input
                type="text"
                name="thawlo_hp"
                autoComplete="off"
                tabIndex={-1}
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </label>
          </span>
          {error && <p className="auth-error" role="alert">{error}</p>}
          {notice && <p className="auth-notice" role="status">{notice}</p>}
          {help && (
            <div
              style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px" }}
              aria-label="Other ways to get in"
            >
              <a href={googleUrl()} style={{ color: "var(--ice)", fontSize: 14, fontWeight: 600, padding: "6px 0" }}>
<svg className="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg> Continue with Google
              </a>
              {help !== "email" && (
                <button type="button" onClick={forgot} disabled={busy || linkWaitSec > 0}
                  style={{ background: "none", border: 0, color: "var(--ice)", font: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer", padding: "6px 0" }}>
                  Forgot password?{linkWaitSec > 0 ? ` (${linkWaitSec}s)` : ""}
                </button>
              )}
              {help === "signin" || help === "email" ? (
                <button type="button" onClick={() => switchTab("up")}
                  style={{ background: "none", border: 0, color: "var(--ice)", font: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer", padding: "6px 0" }}>
                  Create account
                </button>
              ) : (
                <button type="button" onClick={() => switchTab("in")}
                  style={{ background: "none", border: 0, color: "var(--ice)", font: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer", padding: "6px 0" }}>
                  Sign in
                </button>
              )}
            </div>
          )}
          {termsRequired && (
            <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 14, fontWeight: 500, lineHeight: 1.45 }}>
              <input type="checkbox" checked={termsOk} onChange={(e) => setTermsOk(e.target.checked)} required style={{ marginTop: 3, width: 18, height: 18, accentColor: "var(--ice, #4f46e5)", flexShrink: 0 }} />
              <span>I accept the <a href="/terms" target="_blank" rel="noreferrer" style={{ color: "var(--ice)", fontWeight: 700 }}>Terms</a>, including what "lifetime" means for founding, and the <a href="/privacy" target="_blank" rel="noreferrer" style={{ color: "var(--ice)", fontWeight: 700 }}>Privacy</a> page.</span>
            </label>
          )}
          <button className="btn btn-primary auth-submit" disabled={busy || (termsRequired && !termsOk) || (tab === "in" && signinWaitSec > 0)}>
            {busy
              ? "Please wait…"
              : tab === "in" && signinWaitSec > 0
                ? `Wait ${signinWaitSec}s to try again`
                : tab === "in" ? "Sign in" : "Create account"}
          </button>
        </form>

        <div className="auth-links">
          <button type="button" onClick={magic} disabled={busy || linkWaitSec > 0}>
            Email me a magic link{linkWaitSec > 0 ? ` (${linkWaitSec}s)` : ""}
          </button>
          <button type="button" onClick={forgot} disabled={busy || linkWaitSec > 0}>
            Forgot password?{linkWaitSec > 0 ? ` (${linkWaitSec}s)` : ""}
          </button>
        </div>
        {linkWaitSec > 0 && (
          <p className="microcopy auth-micro">
            Another email link can be sent in {linkWaitSec} seconds. Check your spam folder before resending.
          </p>
        )}
        <p className="microcopy auth-micro">The first free check needs no account. An account saves your clients and your trial.</p>
      </div>
    </main>
  );
}
