"use client";
import { useEffect, useState } from "react";
import { saveSession } from "@/lib/auth-client";
import { TERMS_VERSION, TERMS_ACCEPT_KEY } from "@/lib/terms";

export default function CallbackPage() {
  const [msg, setMsg] = useState("Signing you in…");
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const q = new URLSearchParams(window.location.search);
    const access = hash.get("access_token") || q.get("access_token");
    const refresh = hash.get("refresh_token") || q.get("refresh_token") || undefined;
    const expires = Number(hash.get("expires_at") || q.get("expires_at") || 0) || undefined;
    const err = hash.get("error_description") || q.get("error_description") || hash.get("error") || q.get("error");
    if (access) {
      saveSession({ access_token: access, refresh_token: refresh, expires_at: expires });
      // Record Terms acceptance captured before Google/magic sign-in.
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
  return (
    <main className="auth-wrap">
      <div className="auth-card"><h1>Thawlo</h1><p className="auth-sub">{msg}</p></div>
    </main>
  );
}
