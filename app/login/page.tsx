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
        <a className="logo" href="/"><img className="logo-img" src="/thawlo-logo.png" alt="" width={34} height={34} />Thawlo</a>
        <h2>Client went silent?<br /><span className="frozen">Get a reply.</span></h2>
        <ul className="auth-points">
          <li><b>7-day free trial</b> · bring back 5 clients, no card</li>
          <li><b>Answer in seconds</b> · why silent, reply chance, 3 messages</li>
          <li><b>Your voice</b> · sounds like you, you send it yourself</li>
          <li><b>Saved</b> · your limit, your list, what to do next</li>
        </ul>
        <p className="microcopy">Founding $49 once, for life · 10 clients a day, 100 a month · Money back in 14 days</p>
      </aside>
      <div className="auth-card">
        <h1>{tab === "in" ? "Welcome back" : "Create your account"}</h1>
        <p className="auth-sub">{next === "trial" ? "Make your account. Your 7-day free trial starts right after." : "Sign in to see your clients, trial, and plan."}</p>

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
        <p className="microcopy auth-micro">The first free check needs no account. An account saves your clients and your trial.</p>
      </div>
    </main>
  );
}
