/**
 * Phase 1 ecosystem server helpers: personal API keys, outbound webhooks,
 * reply classification, message packs, Instantly BYO-key client.
 * Server-only. Secrets are hashed (API keys) or AES-256-GCM encrypted
 * (Instantly key, same pattern as lib/google.ts) and never logged.
 */
import crypto from "crypto";

export function sbConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}
function sbHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extra };
}
export type SbResult = { ok: boolean; status: number; rows: any[]; setupNeeded: boolean };
export async function sb(path: string, init: RequestInit = {}, extra: Record<string, string> = {}): Promise<SbResult> {
  if (!sbConfigured()) return { ok: false, status: 503, rows: [], setupNeeded: true };
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
      ...init, headers: sbHeaders(extra), cache: "no-store",
    });
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* ignore */ }
    const code = data?.code as string | undefined;
    const setupNeeded = res.status === 404 || code === "PGRST205" || code === "42P01" ||
      /relation .* does not exist|could not find the table|column .* does not exist/i.test(String(data?.message || text));
    return { ok: res.ok, status: res.status, rows: Array.isArray(data) ? data : [], setupNeeded };
  } catch {
    return { ok: false, status: 502, rows: [], setupNeeded: false };
  }
}

// ------------------------------------------------------------ encryption
function encKey(): Buffer {
  const secret = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return crypto.createHash("sha256").update(secret).digest();
}
export function encryptSecret(s: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const e = Buffer.concat([c.update(s, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), e].map((b) => b.toString("base64url")).join(".");
}
export function decryptSecret(s: string): string {
  const [a, b, c] = s.split(".").map((x) => Buffer.from(x, "base64url"));
  const d = crypto.createDecipheriv("aes-256-gcm", encKey(), a);
  d.setAuthTag(b);
  return Buffer.concat([d.update(c), d.final()]).toString();
}

// ------------------------------------------------------------ API keys
export function hashApiKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}
export function newApiKey(): { key: string; hash: string; prefix: string } {
  const key = "thawlo_" + crypto.randomBytes(24).toString("base64url");
  return { key, hash: hashApiKey(key), prefix: key.slice(0, 14) + "…" };
}
export async function verifyApiKey(req: Request): Promise<{ userId: string; scopes: string; keyId: string } | null> {
  const auth = req.headers.get("authorization") || "";
  const raw = (auth.startsWith("Bearer ") ? auth.slice(7) : "") || req.headers.get("x-api-key") || "";
  const key = raw.trim();
  if (!key.startsWith("thawlo_") || key.length < 20 || key.length > 120) return null;
  const res = await sb(`api_keys?key_hash=eq.${hashApiKey(key)}&revoked_at=is.null&select=id,user_id,scopes&limit=1`);
  if (!res.ok || !res.rows[0]) return null;
  const row = res.rows[0];
  // last-used stamp, fire and forget
  sb(`api_keys?id=eq.${row.id}`, { method: "PATCH", body: JSON.stringify({ last_used_at: new Date().toISOString() }) }).catch(() => {});
  return { userId: row.user_id, scopes: row.scopes, keyId: row.id };
}

// ------------------------------------------------------------ webhooks out
export const WEBHOOK_EVENTS = ["client.created", "touch.due", "client.replied", "client.won", "client.lost"] as const;

function isPrivateHost(host: string): boolean {
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[::1\])/.test(host);
}
export function cleanWebhookUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (isPrivateHost(u.hostname)) return null;
    return u.toString().slice(0, 500);
  } catch { return null; }
}

/** Deliver one event to all of the user's active endpoints. Never throws. */
export async function dispatchWebhook(userId: string, event: string, payload: Record<string, unknown>): Promise<void> {
  try {
    const eps = await sb(`webhook_endpoints?user_id=eq.${userId}&active=eq.true&select=id,url,secret,events`);
    if (!eps.ok) return;
    for (const ep of eps.rows) {
      if (!String(ep.events || "").split(",").map((s: string) => s.trim()).includes(event)) continue;
      await deliverTo(ep, userId, event, payload);
    }
  } catch { /* webhook failure must never break the main action */ }
}

export async function deliverTo(
  ep: { id: string; url: string; secret: string },
  userId: string, event: string, payload: Record<string, unknown>,
): Promise<{ ok: boolean; status: number | null; detail: string }> {
  const body = JSON.stringify({ event, at: new Date().toISOString(), data: payload });
  const sig = crypto.createHmac("sha256", ep.secret).update(body).digest("hex");
  let status: number | null = null;
  let ok = false;
  let detail = "";
  try {
    const res = await fetch(ep.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Thawlo-Event": event, "X-Thawlo-Signature": `sha256=${sig}` },
      body, signal: AbortSignal.timeout(5000), redirect: "manual",
    });
    status = res.status;
    ok = res.status >= 200 && res.status < 300;
    detail = ok ? "Delivered" : `Receiver answered ${res.status}`;
  } catch (e: any) {
    detail = e?.name === "TimeoutError" ? "Receiver timed out" : "Could not reach receiver";
  }
  await sb("webhook_deliveries", {
    method: "POST",
    body: JSON.stringify({ user_id: userId, endpoint_id: ep.id, event, status, ok, detail }),
  }).catch(() => {});
  return { ok, status, detail };
}

// ------------------------------------------------------------ reply mode
export type ReplyAdvice = { type: string; label: string; answer: string; nextStep: string; stage: string };
export function classifyReply(reply: string, firstName: string, links: { booking?: string; payment?: string }): ReplyAdvice {
  const t = " " + reply.toLowerCase() + " ";
  const book = links.booking ? ` Here is my calendar, pick any time: ${links.booking}` : " Want a short call this week? Tell me a time that suits you.";
  const pay = links.payment ? ` You can start here whenever ready: ${links.payment}` : "";
  if (/\b(no|not interested|stop|unsubscribe|remove|pass)\b/.test(t) && !/\bnot now\b/.test(t)) {
    return { type: "no", label: "Clear no", stage: "lost",
      answer: `Hi ${firstName}, thank you for telling me straight. I will close this out on my side. If things change later, just reply here. Wishing you well.`,
      nextStep: "Mark lost, stop all follow-ups, keep the door open." };
  }
  if (/\b(price|cost|how much|budget|expensive|discount|cheaper)\b/.test(t)) {
    return { type: "price", label: "Asking about price", stage: "replied",
      answer: `Hi ${firstName}, fair question. The full thing is one price, and we can also start with one small piece first so you see value before committing. Want me to send both options here, short and clear?${pay}`,
      nextStep: "Send two clear options, small start first, with payment link." };
  }
  if (/\b(later|next month|next quarter|busy|not now|timing|after|wait)\b/.test(t)) {
    return { type: "timing", label: "Bad timing, not a no", stage: "replied",
      answer: `Hi ${firstName}, no problem at all. I will check back at a better time so this does not sit on your list. Is next month better, or should I ask again later than that?`,
      nextStep: "Agree a check-back date, set it as the next follow-up, then wait." };
  }
  if (/\b(send|proposal|details|info|document|deck|quote)\b/.test(t)) {
    return { type: "send-info", label: "Wants details sent", stage: "replied",
      answer: `Hi ${firstName}, sending it here now, kept short: what you get, the price options, and the first small step. After you look, one reply is enough: yes, no, or change this part.${book}`,
      nextStep: "Send the short proposal today, then set a Day 3 proposal follow-up." };
  }
  if (/\b(call|meet|meeting|zoom|talk|book|schedule|tomorrow|today|monday|tuesday|wednesday|thursday|friday)\b/.test(t)) {
    return { type: "meeting", label: "Open to a call", stage: "replied",
      answer: `Hi ${firstName}, perfect. A short call is easiest.${book} If none of those fit, tell me two times and I will match one.`,
      nextStep: "Book the call now, mark meeting booked, send one reminder the day before." };
  }
  if (/\b(yes|sure|ok|okay|sounds good|interested|let'?s|go ahead|start)\b/.test(t)) {
    return { type: "yes", label: "Positive reply", stage: "replied",
      answer: `Hi ${firstName}, great. The smallest first step is quick to start.${pay}${book} Reply here if anything is unclear and I will sort it.`,
      nextStep: "Give one clear start step: payment link or booked call, today." };
  }
  return { type: "unclear", label: "Reply received, keep it moving", stage: "replied",
    answer: `Hi ${firstName}, thanks for getting back to me. So I do not guess wrong: is the next step a short call, seeing the options in writing, or parking this for later? One word is fine.`,
    nextStep: "Ask one easy question, answer within the hour, set next step + date." };
}

// ------------------------------------------------------------ message packs
export function messagePack(kind: "proposal" | "testimonial" | "referral", firstName: string,
  company: string, links: { booking?: string; payment?: string }): Array<[string, string]> {
  const book = links.booking ? ` Pick any time here: ${links.booking}` : "";
  const pay = links.payment ? ` Start link: ${links.payment}` : "";
  if (kind === "proposal") return [
    ["Proposal Day 3", `Hi ${firstName}, quick check on the proposal I sent. Which part should I make clearer: the work, the price, or the start date? One word is enough.`],
    ["Proposal Day 7", `Hi ${firstName}, I kept the proposal short on purpose. We can also start with the smallest piece first, then decide on the rest.${pay}`],
    ["Proposal Day 14", `Hi ${firstName}, should I keep this open for you, or close it out for now? Either answer is completely fine, it just helps me plan.${book}`],
  ];
  if (kind === "testimonial") return [
    ["Testimonial ask", `Hi ${firstName}, glad we got this done together. Would you be open to 2-3 lines I can show future clients? Your words, I will not change them. Even one honest sentence helps a lot.`],
    ["Easy version", `Hi ${firstName}, to make it easy: what was the problem before, and what changed after? Reply in your own words, short is perfect.`],
    ["Review link", `Hi ${firstName}, if a public review is easier than a quote, that helps just as much. Thank you either way for trusting me with ${company || "your work"}.`],
  ];
  return [
    ["Referral ask", `Hi ${firstName}, quick one. Do you know one person with the same problem you had before we worked together? Happy to give them the same small first step, no pressure on them or you.`],
    ["Intro helper", `Hi ${firstName}, if someone comes to mind, this line is enough to forward: "They helped us, worth a short chat." I will take it from there and keep you out of the middle.`],
    ["Thank you", `Hi ${firstName}, thank you for thinking of me. Anyone you send my way gets my best work, your name is on it too.`],
  ];
}

// ------------------------------------------------------------ Instantly
export const INSTANTLY_BASE = "https://api.instantly.ai/api/v2";
export type InstantlyResult = { ok: boolean; status: number; data: any; error: string };

export async function instantlyCall(apiKey: string, method: string, path: string, body?: unknown): Promise<InstantlyResult> {
  try {
    const res = await fetch(`${INSTANTLY_BASE}${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store", signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
    if (res.ok) return { ok: true, status: res.status, data, error: "" };
    const msg = String(data?.message || data?.error || "").slice(0, 200);
    const friendly =
      res.status === 401 || res.status === 403 ? "Instantly rejected that API key. Check the key and that your plan includes API access (Growth or above)."
      : res.status === 404 ? "Instantly could not find that item. It may have been deleted in Instantly."
      : res.status === 429 ? "Instantly rate limit hit. Wait a minute and try again."
      : `Instantly answered ${res.status}${msg ? ": " + msg : ""}. Nothing was changed.`;
    return { ok: false, status: res.status, data, error: friendly };
  } catch (e: any) {
    return { ok: false, status: 0, data: null,
      error: e?.name === "TimeoutError" ? "Instantly took too long to answer. Try again." : "Could not reach Instantly. Check your connection and try again." };
  }
}

/** Build the Instantly campaign create payload. Pure function, unit-testable. */
export function buildInstantlyCampaign(name: string, steps: Array<{ day: number; subject: string; body: string }>) {
  return {
    name: name.slice(0, 120),
    campaign_schedule: {
      schedules: [{
        name: "Weekdays",
        timing: { from: "09:00", to: "17:00" },
        days: { "0": false, "1": true, "2": true, "3": true, "4": true, "5": true, "6": false },
        timezone: "Etc/GMT+12",
      }],
    },
    sequences: [{
      steps: steps.map((s, i) => ({
        type: "email",
        delay: i === 0 ? 0 : Math.max(1, s.day - steps[i - 1].day),
        variants: [{ subject: s.subject.slice(0, 200), body: s.body.slice(0, 5000) }],
      })),
    }],
    stop_on_reply: true,
    stop_on_auto_reply: false,
    link_tracking: false,
    open_tracking: false,
    text_only: true,
  };
}

export function revivalSteps(firstName: string, company: string, links: { booking?: string; payment?: string }) {
  const book = links.booking ? `\n\nPick any time here: ${links.booking}` : "";
  return [
    { day: 0, subject: "Quick one", body: `Hi ${firstName},\n\nQuick one so you do not have to write much. Which is closest?\nA) still interested\nB) timing is bad\nC) close it out\n\nOne letter is fine.${book}` },
    { day: 3, subject: "One small idea", body: `Hi ${firstName},\n\nI put one small helpful idea together for ${company || "you"} based on what we discussed. Want me to send it here? No pitch, just the useful part.` },
    { day: 7, subject: "Start smaller?", body: `Hi ${firstName},\n\nMaybe the full thing felt like too much. We can start with one small piece first and decide after. Want the small version?${links.payment ? `\n\nStart link: ${links.payment}` : ""}` },
    { day: 14, subject: "Closing this out", body: `Hi ${firstName},\n\nI will close this out on my side so I stop bothering you. If timing changes, just reply here and we pick it up. All good either way.` },
  ];
}
