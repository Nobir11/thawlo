"use client";
import { useEffect, useState } from "react";
import { saveSession } from "@/lib/auth-client";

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
      window.location.href = "/dashboard";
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
