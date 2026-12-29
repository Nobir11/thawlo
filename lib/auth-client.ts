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

async function authFetch(path: string, body: unknown): Promise<any> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error("Sign-in is not connected yet. Try again soon.");
  const res = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
    method: "POST",
    headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error_description || data.msg || data.message || data.error || "Something went wrong. Check your details and try again.");
  }
  return data;
}

export async function signUp(email: string, password: string): Promise<Session | null> {
  const data = await authFetch("/signup", { email, password });
  if (data.access_token) { saveSession(data); return data; }
  return null; // email confirmation required
}
export async function signIn(email: string, password: string): Promise<Session> {
  const data = await authFetch("/token?grant_type=password", { email, password });
  saveSession(data);
  return data;
}
export async function magicLink(email: string) {
  const redirect = `${window.location.origin}/auth/callback`;
  await authFetch(`/otp?redirect_to=${encodeURIComponent(redirect)}`, { email, create_user: true });
}
export async function forgotPassword(email: string) {
  const redirect = `${window.location.origin}/auth/callback`;
  await authFetch(`/recover?redirect_to=${encodeURIComponent(redirect)}`, { email });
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
