/** Browser-side Supabase Auth via REST. Anon key only, never service key. */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const KEY = "thawlo_session";

export type Session = {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  user?: { id?: string; email?: string };
};

export function saveSession(s: Session) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
}
export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch { return null; }
}
export function clearSession() {
  try { localStorage.removeItem(KEY); } catch {}
}

/* ------------------------------------------------------------------ */
/* Errors: never show raw Supabase text, never confirm an account      */
/* exists. Every message below is safe to show for any email address.  */
/* ------------------------------------------------------------------ */

export type AuthErrorKind =
  | "invalid_credentials"
  | "already_registered"
  | "weak_password"
  | "invalid_email"
  | "rate_limited"
  | "signup_disabled"
  | "network"
  | "not_configured"
  | "unknown";

export class AuthError extends Error {
  kind: AuthErrorKind;
  status?: number;
  constructor(kind: AuthErrorKind, message: string, status?: number) {
    super(message);
    this.name = "AuthError";
    this.kind = kind;
    this.status = status;
  }
}

/** Generic, anti-enumeration copy. Same words whether or not the email has an account. */
export const FORGOT_GENERIC =
  "If this email has a Thawlo account, a password reset link is on its way. Check your inbox and spam folder. If you signed up with Google, use Continue with Google instead. If you have no account yet, create one below.";
export const MAGIC_GENERIC =
  "If this email can sign in to Thawlo, a magic link is on its way. Check your inbox and spam folder. If you signed up with Google, Continue with Google is faster.";
export const SIGNUP_GENERIC =
  "Check your email to confirm your account, then sign in. If this email already has a Thawlo account, sign in instead, use Continue with Google, or tap Forgot password.";
export const SIGNIN_GENERIC =
  "We could not sign you in with that email and password. Check the password and try again. If you signed up with Google, use Continue with Google. If you just created your account, tap the confirm link in your email first. Forgot your password, or no account yet? Use the options below.";
export const RATE_LIMITED =
  "Too many tries. Wait a minute, then try again.";

function kindFromResponse(status: number, data: any): AuthErrorKind {
  const code = String(data?.error_code || data?.code || "").toLowerCase();
  const text = String(
    data?.error_description || data?.msg || data?.message || data?.error || ""
  ).toLowerCase();

  if (status === 429 || code.includes("rate_limit") || text.includes("rate limit") || text.includes("too many")) {
    return "rate_limited";
  }
  // email_not_confirmed is folded into invalid_credentials on purpose:
  // telling the difference would confirm the account (and password) exist.
  if (
    code === "invalid_credentials" ||
    code === "email_not_confirmed" ||
    text.includes("invalid login credentials") ||
    text.includes("email not confirmed")
  ) {
    return "invalid_credentials";
  }
  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    text.includes("already registered") ||
    text.includes("already exists")
  ) {
    return "already_registered";
  }
  if (code === "weak_password" || text.includes("password should be") || text.includes("password is too weak")) {
    return "weak_password";
  }
  if (
    code === "email_address_invalid" ||
    code === "validation_failed" ||
    text.includes("invalid email") ||
    text.includes("unable to validate email")
  ) {
    return "invalid_email";
  }
  if (code === "signup_disabled" || text.includes("signups not allowed")) {
    return "signup_disabled";
  }
  return "unknown";
}

const KIND_MESSAGE: Record<AuthErrorKind, string> = {
  invalid_credentials: SIGNIN_GENERIC,
  already_registered: SIGNUP_GENERIC,
  weak_password: "That password is too weak. Use at least 6 characters, with a mix of letters and numbers.",
  invalid_email: "Enter a valid email address.",
  rate_limited: RATE_LIMITED,
  signup_disabled: "New accounts are paused right now. Try Continue with Google, or check back soon.",
  network: "We could not reach the sign-in service. Check your connection and try again.",
  not_configured: "Sign-in is not connected yet. Try again soon.",
  unknown: "Something went wrong. Check your details and try again.",
};

export function authErrorMessage(err: unknown): string {
  if (err instanceof AuthError) return err.message;
  return KIND_MESSAGE.unknown;
}

async function authFetch(path: string, body: unknown): Promise<any> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new AuthError("not_configured", KIND_MESSAGE.not_configured);
  }
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
      method: "POST",
      headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthError("network", KIND_MESSAGE.network);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const kind = kindFromResponse(res.status, data);
    throw new AuthError(kind, KIND_MESSAGE[kind], res.status);
  }
  return data;
}

export function isValidEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
}

function normalize(email: string): string {
  return email.trim().toLowerCase();
}

export async function signUp(email: string, password: string): Promise<Session | null> {
  const data = await authFetch("/signup", { email: normalize(email), password });
  if (data.access_token) { saveSession(data); return data; }
  // No session means email confirmation is required. Supabase also returns
  // this shape (empty identities) when the email already has an account,
  // so the caller must show the same generic notice either way.
  return null;
}
export async function signIn(email: string, password: string): Promise<Session> {
  const data = await authFetch("/token?grant_type=password", { email: normalize(email), password });
  saveSession(data);
  return data;
}
export async function magicLink(email: string) {
  const redirect = `${window.location.origin}/auth/callback`;
  try {
    await authFetch(`/otp?redirect_to=${encodeURIComponent(redirect)}`, {
      email: normalize(email),
      create_user: true,
    });
  } catch (err) {
    // Only rate limits are surfaced; anything else stays generic so the
    // response never reveals whether the email has an account.
    if (err instanceof AuthError && err.kind === "rate_limited") throw err;
    if (err instanceof AuthError && err.kind === "not_configured") throw err;
  }
}
export async function forgotPassword(email: string) {
  const redirect = `${window.location.origin}/auth/callback`;
  try {
    await authFetch(`/recover?redirect_to=${encodeURIComponent(redirect)}`, {
      email: normalize(email),
    });
  } catch (err) {
    // Same rule as magicLink: the caller always shows FORGOT_GENERIC,
    // except for a rate limit, which reveals nothing about the account.
    if (err instanceof AuthError && err.kind === "rate_limited") throw err;
    if (err instanceof AuthError && err.kind === "not_configured") throw err;
  }
}
export async function updatePassword(accessToken: string, password: string) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new AuthError("not_configured", KIND_MESSAGE.not_configured);
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/auth/v1/user`, { method: "PUT", headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
  } catch { throw new AuthError("network", KIND_MESSAGE.network); }
  if (!res.ok) { const data = await res.json().catch(() => ({})); const kind = kindFromResponse(res.status, data); throw new AuthError(kind, KIND_MESSAGE[kind], res.status); }
}
export function googleUrl(): string {
  const redirect = typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : "https://thawlo.vercel.app/auth/callback";
  return `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirect)}`;
}
export async function refreshSession(): Promise<Session | null> {
  const s = loadSession();
  if (!s?.refresh_token) return s;
  if (s.expires_at && s.expires_at * 1000 > Date.now() + 60000) return s;
  try {
    const data = await authFetch("/token?grant_type=refresh_token", { refresh_token: s.refresh_token });
    saveSession(data);
    return data;
  } catch { clearSession(); return null; }
}
export async function signOut() {
  const s = loadSession();
  clearSession();
  if (s?.access_token && SUPABASE_URL) {
    try {
      await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
        method: "POST",
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${s.access_token}` },
      });
    } catch {}
  }
}

/* ------------------------------------------------------------------ */
/* Client-side email-link limiter (forgot + magic share one budget,    */
/* so switching buttons cannot bypass it). This is a UX guard only;    */
/* the real limits live in Supabase Auth rate-limit settings.          */
/* ------------------------------------------------------------------ */

export const EMAIL_LINK_COOLDOWN_SEC = 60;
export const EMAIL_LINK_MAX_PER_WINDOW = 5;
export const EMAIL_LINK_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const LINK_KEY = "thawlo_email_link_attempts";

function linkAttempts(now: number): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LINK_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (t): t is number => typeof t === "number" && now - t < EMAIL_LINK_WINDOW_MS
    );
  } catch {
    return [];
  }
}

/** Seconds the user must wait before another email link, or 0 if allowed. */
export function emailLinkWaitSec(now = Date.now()): number {
  const attempts = linkAttempts(now);
  if (attempts.length === 0) return 0;
  const last = Math.max(...attempts);
  const cooldown = Math.ceil((last + EMAIL_LINK_COOLDOWN_SEC * 1000 - now) / 1000);
  if (attempts.length >= EMAIL_LINK_MAX_PER_WINDOW) {
    const oldest = Math.min(...attempts);
    const windowWait = Math.ceil((oldest + EMAIL_LINK_WINDOW_MS - now) / 1000);
    return Math.max(cooldown, windowWait, 1);
  }
  return Math.max(cooldown, 0);
}

export function recordEmailLinkAttempt(now = Date.now()) {
  try {
    const attempts = [...linkAttempts(now), now];
    localStorage.setItem(LINK_KEY, JSON.stringify(attempts));
  } catch {}
}
