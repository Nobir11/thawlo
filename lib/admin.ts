/** Admin CRM/CMS server helpers. Owner-only, service key server-side only. */
import { verifyUser } from "@/lib/entitlement";

export const OWNER_EMAIL = "nobir.contact@gmail.com";

export function supabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}
export function sbHeaders(): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}
export async function requireOwner(req: Request): Promise<{ id: string; email: string } | null> {
  const user = await verifyUser(req);
  if (!user) return null;
  return user.email.toLowerCase() === OWNER_EMAIL ? user : null;
}
export async function sbGet<T>(path: string): Promise<T[] | null> {
  if (!supabaseConfigured()) return null;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
      headers: sbHeaders(), cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as T[];
  } catch { return null; }
}

export type SiteSettings = { announcement: string; foundingSpots: string; maintenance: string };
export const DEFAULT_SETTINGS: SiteSettings = { announcement: "", foundingSpots: "", maintenance: "" };

export async function getSettings(): Promise<SiteSettings> {
  const rows = await sbGet<{ key: string; value: string }>("site_settings?select=key,value");
  if (!rows) return { ...DEFAULT_SETTINGS };
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (r.key === "announcement") out.announcement = String(r.value || "").slice(0, 300);
    if (r.key === "founding_spots") out.foundingSpots = String(r.value || "").slice(0, 10);
    if (r.key === "maintenance") out.maintenance = String(r.value || "").slice(0, 300);
  }
  return out;
}
