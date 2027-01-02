/** Site settings (banner/spots/CMS text) read from Supabase. Edited from the separate thawlo-admin app. */

export function supabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}
export function sbHeaders(): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}
export async function sbGet<T>(path: string): Promise<T[] | null> {
  if (!supabaseConfigured()) return null;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
      headers: sbHeaders(), next: { revalidate: 60 },
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    return (await res.json()) as T[];
  } catch { return null; }
}

export type SiteSettings = {
  announcement: string;
  foundingSpots: string;
  maintenance: string;
  /** "on" (default) or "off" — hides/replaces trial CTAs with founding. */
  trialOn: string;
  /** "on" (default) or "off" — changes free-check wording. */
  freeCheckOn: string;
  /** Optional line shown near pricing. Empty = hidden. */
  priceText: string;
  /** Optional hero CMS text. Empty = current built-in defaults. */
  heroHeadline: string;
  heroSub: string;
  heroCta: string;
  /** Exit popup: "on" (default) or "off". */
  popupOn: string;
  /** Exit popup copy. Empty = current built-in (trial-aware) defaults. */
  popupTitle: string;
  popupText: string;
  popupCta: string;
  /** Seconds on page before exit intent arms. Empty/invalid = 45. */
  popupDelaySec: string;
  ecosystemOn: string;
  instantlyOn: string;
  apiOn: string;
  /** Visit offer messages, admin-controlled. Default OFF, no invented discount. */
  offerOn: string;
  offerFirstPercent: string;
  offerFirstCode: string;
  offerFirstMessage: string;
  offerSecondPercent: string;
  offerSecondCode: string;
  offerSecondMessage: string;
  /** Seconds before the offer card slides in. Empty/invalid = 8. */
  offerDelaySec: string;
};

export const DEFAULT_SETTINGS: SiteSettings = {
  announcement: "",
  foundingSpots: "",
  maintenance: "",
  trialOn: "on",
  freeCheckOn: "on",
  priceText: "",
  heroHeadline: "",
  heroSub: "",
  heroCta: "",
  popupOn: "on",
  popupTitle: "",
  popupText: "",
  popupCta: "",
  popupDelaySec: "",
  ecosystemOn: "on",
  instantlyOn: "on",
  apiOn: "on",
  offerOn: "off",
  offerFirstPercent: "",
  offerFirstCode: "",
  offerFirstMessage: "",
  offerSecondPercent: "",
  offerSecondCode: "",
  offerSecondMessage: "",
  offerDelaySec: "",
};

/** A toggle is on unless it is explicitly set to "off" (or false/0/no). */
export function settingOn(value: string | undefined): boolean {
  return !["off", "false", "0", "no"].includes(String(value ?? "on").trim().toLowerCase());
}

const KEY_MAP: Record<string, { field: keyof SiteSettings; max: number }> = {
  announcement: { field: "announcement", max: 300 },
  founding_spots: { field: "foundingSpots", max: 10 },
  foundingSpots: { field: "foundingSpots", max: 10 },
  maintenance: { field: "maintenance", max: 300 },
  trial_on: { field: "trialOn", max: 10 },
  trialOn: { field: "trialOn", max: 10 },
  free_check_on: { field: "freeCheckOn", max: 10 },
  freeCheckOn: { field: "freeCheckOn", max: 10 },
  price_text: { field: "priceText", max: 300 },
  priceText: { field: "priceText", max: 300 },
  hero_headline: { field: "heroHeadline", max: 160 },
  heroHeadline: { field: "heroHeadline", max: 160 },
  hero_sub: { field: "heroSub", max: 300 },
  heroSub: { field: "heroSub", max: 300 },
  hero_cta: { field: "heroCta", max: 80 },
  heroCta: { field: "heroCta", max: 80 },
  popup_on: { field: "popupOn", max: 10 },
  popupOn: { field: "popupOn", max: 10 },
  popup_title: { field: "popupTitle", max: 120 },
  popupTitle: { field: "popupTitle", max: 120 },
  popup_text: { field: "popupText", max: 300 },
  popupText: { field: "popupText", max: 300 },
  popup_cta: { field: "popupCta", max: 80 },
  popupCta: { field: "popupCta", max: 80 },
  popup_delay_sec: { field: "popupDelaySec", max: 6 },
  popupDelaySec: { field: "popupDelaySec", max: 6 },
  ecosystem_on: { field: "ecosystemOn", max: 10 },
  instantly_on: { field: "instantlyOn", max: 10 },
  api_on: { field: "apiOn", max: 10 },
  offer_on: { field: "offerOn", max: 10 },
  offer_first_percent: { field: "offerFirstPercent", max: 3 },
  offer_first_code: { field: "offerFirstCode", max: 32 },
  offer_first_message: { field: "offerFirstMessage", max: 300 },
  offer_second_percent: { field: "offerSecondPercent", max: 3 },
  offer_second_code: { field: "offerSecondCode", max: 32 },
  offer_second_message: { field: "offerSecondMessage", max: 300 },
  offer_delay_sec: { field: "offerDelaySec", max: 6 },
};

/** Visit-offer delay in seconds: default 8, clamped 0-600. */
export function offerDelaySeconds(value: string | undefined): number {
  const n = Number(String(value ?? "").trim());
  if (!Number.isFinite(n) || String(value ?? "").trim() === "") return 8;
  return Math.min(600, Math.max(0, Math.round(n)));
}

/** Popup arm delay in seconds: default 45, clamped 0-600. */
export function popupDelaySeconds(value: string | undefined): number {
  const n = Number(String(value ?? "").trim());
  if (!Number.isFinite(n) || String(value ?? "").trim() === "") return 45;
  return Math.min(600, Math.max(0, Math.round(n)));
}

let settingsCache: { at: number; value: SiteSettings } | null = null;
export async function getSettings(): Promise<SiteSettings> {
  if (settingsCache && Date.now() - settingsCache.at < 60_000) return settingsCache.value;
  const rows = await sbGet<{ key: string; value: string }>("site_settings?select=key,value");
  if (!rows) return { ...DEFAULT_SETTINGS };
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    const spec = KEY_MAP[r.key];
    if (spec) out[spec.field] = String(r.value || "").slice(0, spec.max);
  }
  settingsCache = { at: Date.now(), value: out };
  return out;
}
