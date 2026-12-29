"use client";
import { useEffect, useState } from "react";
import { signIn, signUp, magicLink, forgotPassword, googleUrl, loadSession } from "@/lib/auth-client";

export default function LoginPage() {
  const [tab, setTab] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [next, setNext] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setNext(q.get("next") || "");
    if (q.get("tab") === "up") setTab("up");
    if (loadSession()?.access_token) window.location.href = "/dashboard";
  }, []);

  async function afterAuth(userEmail: string) {
    if (next === "trial") {
      try {
        await fetch("/api/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: userEmail }) });
      } catch {}
    }
    window.location.href = "/dashboard";
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setNotice("");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { setError("Enter a valid email address."); return; }
    if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
    setBusy(true);
    try {
      if (tab === "up") {
        const s = await signUp(email.trim(), password);
        if (!s) { setNotice("Account created. Check your email to confirm, then sign in."); setTab("in"); }
        else await afterAuth(email.trim());
      } else {
        await signIn(email.trim(), password);
        await afterAuth(email.trim());
      }
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally { setBusy(false); }
  }

  async function magic() {
    setError(""); setNotice("");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { setError("Type your email first, then tap magic link."); return; }
    setBusy(true);
    try { await magicLink(email.trim()); setNotice("Magic link sent. Check your email and tap the link."); }
    catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function forgot() {
    setError(""); setNotice("");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { setError("Type your email first, then tap forgot password."); return; }
    setBusy(true);
    try { await forgotPassword(email.trim()); setNotice("Password reset email sent. Check your inbox."); }
    catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <main className="auth-wrap auth-split">
      <aside className="auth-side">
        <a className="logo" href="/"><span className="logo-mark" aria-hidden="true" />Thawlo</a>
        <h2>Silent leads aren&rsquo;t dead.<br /><span className="frozen">They&rsquo;re frozen.</span></h2>
        <ul className="auth-points">
          <li><b>7-day free trial</b> · 5 full revivals, no card</li>
          <li><b>Diagnosis in seconds</b> · score, stall reason, 3 touches</li>
          <li><b>Your voice</b> · personalized, manual send only</li>
          <li><b>Tracked</b> · quota, history, next-step guidance</li>
        </ul>
        <p className="microcopy">Founding lifetime $49 once · 10/day, 100/month · 14-day money-back guarantee</p>
      </aside>
      <div className="auth-card">
        <h1>{tab === "in" ? "Welcome back" : "Create your account"}</h1>
        <p className="auth-sub">{next === "trial" ? "One account. Your 7-day free trial starts right after." : "Sign in to your revivals, trial, and plan."}</p>

        <a className="btn btn-ghost auth-google" href={googleUrl()}>
          <span className="g-mark" aria-hidden="true">G</span> Continue with Google
        </a>
        <div className="auth-or"><span>or with email</span></div>

        <div className="auth-tabs" role="tablist">
          <button type="button" className={tab === "in" ? "on" : ""} onClick={() => setTab("in")}>Sign in</button>
          <button type="button" className={tab === "up" ? "on" : ""} onClick={() => setTab("up")}>Create account</button>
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
          {error && <p className="auth-error" role="alert">{error}</p>}
          {notice && <p className="auth-notice" role="status">{notice}</p>}
          <button className="btn btn-primary auth-submit" disabled={busy}>
            {busy ? "Please wait…" : tab === "in" ? "Sign in" : "Create account"}
          </button>
        </form>

        <div className="auth-links">
          <button type="button" onClick={magic} disabled={busy}>Email me a magic link</button>
          <button type="button" onClick={forgot} disabled={busy}>Forgot password?</button>
        </div>
        <p className="microcopy auth-micro">Free diagnosis needs no account. Account is for trial, saved revivals, and payment.</p>
      </div>
    </main>
  );
}
