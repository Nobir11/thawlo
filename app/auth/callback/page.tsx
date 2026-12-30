"use client";
import { useEffect, useState } from "react";
import { saveSession, updatePassword, authErrorMessage } from "@/lib/auth-client";
import { TERMS_VERSION, TERMS_ACCEPT_KEY } from "@/lib/terms";

export default function CallbackPage() {
  const [msg, setMsg] = useState("Signing you in…");
  const [recoveryToken, setRecoveryToken] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const q = new URLSearchParams(window.location.search);
    const access = hash.get("access_token") || q.get("access_token");
    const refresh = hash.get("refresh_token") || q.get("refresh_token") || undefined;
    const expires = Number(hash.get("expires_at") || q.get("expires_at") || 0) || undefined;
    const type = hash.get("type") || q.get("type");
    const err = hash.get("error_description") || q.get("error_description") || hash.get("error") || q.get("error");
    if (access && type === "recovery") {
      saveSession({ access_token: access, refresh_token: refresh, expires_at: expires });
      setRecoveryToken(access);
      setMsg("Choose a new password for your Thawlo account.");
      return;
    }
    if (access) {
      saveSession({ access_token: access, refresh_token: refresh, expires_at: expires });
      (async () => {
        try {
          const raw = localStorage.getItem(TERMS_ACCEPT_KEY);
          const pending = raw ? JSON.parse(raw) : null;
          if (pending?.version === TERMS_VERSION) {
            await fetch("/api/terms-accept", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${access}` }, body: JSON.stringify({ termsAccepted: true, termsVersion: TERMS_VERSION, source: pending.source || "oauth" }) });
            localStorage.removeItem(TERMS_ACCEPT_KEY);
          }
        } catch {}
        window.location.href = "/dashboard";
      })();
    } else {
      setMsg(err ? `Sign-in failed: ${err}` : "No sign-in token found. Try signing in again.");
      setTimeout(() => { window.location.href = "/login"; }, 2500);
    }
  }, []);
  async function reset(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
    setBusy(true);
    try { await updatePassword(recoveryToken, password); window.location.href = "/dashboard"; }
    catch (err) { setError(authErrorMessage(err)); }
    finally { setBusy(false); }
  }
  return (
    <main className="auth-wrap">
      <div className="auth-card"><h1>{recoveryToken ? "New password" : "Thawlo"}</h1><p className="auth-sub">{msg}</p>
      {recoveryToken && (
        <form onSubmit={reset} className="auth-form">
          <label>New password<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimum 6 characters" required /></label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="btn btn-primary auth-submit" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
        </form>
      )}</div>
    </main>
  );
}
