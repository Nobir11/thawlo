/**
 * Personal CRM (clients + follow-ups), server-only.
 *
 * Same security model as the rest of Thawlo: the service-role key lives
 * only here, every query is filtered by the verified user_id, and the
 * tables themselves revoke anon/authenticated (see
 * supabase/migrations/20261230000006_crm.sql).
 *
 * Graceful before the migration runs: a missing table (PostgREST
 * PGRST205 / Postgres 42P01 / 404) returns setupNeeded=true with empty
 * data instead of throwing, so the dashboard shows a setup note and the
 * rest of the product keeps working.
 */
import { cleanEmail } from "@/lib/security";

export const CLIENT_STAGES = ["silent", "following", "replied", "won", "lost"] as const;
export const FOLLOWUP_STATUSES = ["pending", "done", "skipped"] as const;
export const FOLLOWUP_CHANNELS = ["email", "linkedin", "instagram", "whatsapp", "x", "call", "other"] as const;

export const MAX_CLIENTS = 500;
export const MAX_FOLLOWUPS = 1000;
export const LIST_CLIENTS = 200;
export const LIST_FOLLOWUPS = 300;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function configured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extra };
}

type RestResult = { ok: boolean; status: number; rows: any[]; setupNeeded: boolean; total: number | null };

async function rest(path: string, init: RequestInit = {}, extraHeaders: Record<string, string> = {}): Promise<RestResult> {
  if (!configured()) return { ok: false, status: 503, rows: [], setupNeeded: true, total: null };
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
      ...init,
      headers: headers(extraHeaders),
      cache: "no-store",
    });
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON error body */ }
    const code = data?.code as string | undefined;
    const setupNeeded =
      res.status === 404 || code === "PGRST205" || code === "42P01" ||
      /relation .* does not exist|could not find the table/i.test(String(data?.message || text));
    const totalRaw = Number((res.headers.get("content-range") || "").split("/")[1]);
    return {
      ok: res.ok,
      status: res.status,
      rows: Array.isArray(data) ? data : [],
      setupNeeded,
      total: Number.isFinite(totalRaw) ? totalRaw : null,
    };
  } catch {
    return { ok: false, status: 502, rows: [], setupNeeded: false, total: null };
  }
}

// ------------------------------------------------------------ validation
const clean = (v: unknown, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const orNull = (s: string): string | null => (s ? s : null);

/** http(s) URL or empty. Bare domains get https:// so pasted links work. */
export function cleanUrl(v: unknown): string | null | undefined {
  const raw = clean(v, 500);
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
    if (!u.hostname.includes(".")) return undefined;
    return u.toString().slice(0, 500);
  } catch {
    return undefined;
  }
}

function cleanDate(v: unknown): string | null | undefined {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string") return undefined;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return undefined;
  const year = d.getUTCFullYear();
  if (year < 2000 || year > 2100) return undefined;
  return d.toISOString();
}

export type ClientInput = Record<string, unknown>;

/**
 * Validate a client payload. With partial=true only provided fields are
 * returned (PATCH); otherwise name is required (POST). Returns {error}
 * with a human message, or {row} ready for PostgREST (no user_id yet).
 */
export function validateClient(
  body: Record<string, unknown>,
  partial: boolean,
): { error: string } | { row: ClientInput } {
  const row: ClientInput = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);

  if (!partial || has("name")) {
    const name = clean(body.name, 120);
    if (!name) return { error: "Give the client a name." };
    row.name = name;
  }
  if (has("company")) row.company = orNull(clean(body.company, 160));
  if (has("phone")) {
    const phone = clean(body.phone, 40);
    if (phone && !/^[+0-9][0-9\s().-]*$/.test(phone)) return { error: "That phone number looks wrong." };
    row.phone = orNull(phone);
  }
  if (has("email")) {
    const raw = clean(body.email, 200);
    if (raw && !cleanEmail(raw)) return { error: "That email looks wrong." };
    row.email = raw ? cleanEmail(raw) : null;
  }
  for (const [key, col] of [["linkedinUrl", "linkedin_url"], ["socialUrl", "social_url"]] as const) {
    if (has(key)) {
      const url = cleanUrl(body[key]);
      if (url === undefined) return { error: "That link looks wrong. Paste a full web link." };
      row[col] = url;
    }
  }
  if (has("stage")) {
    if (!(CLIENT_STAGES as readonly string[]).includes(String(body.stage))) {
      return { error: "Pick a stage: silent, following, replied, won, or lost." };
    }
    row.stage = body.stage;
  }
  if (has("dealValue")) {
    if (body.dealValue === null || body.dealValue === "") row.deal_value = null;
    else {
      const n = typeof body.dealValue === "number" ? body.dealValue : Number(body.dealValue);
      if (!Number.isFinite(n) || n < 0 || n > 10_000_000) {
        return { error: "Deal value must be a number between 0 and 10,000,000." };
      }
      row.deal_value = Math.round(n * 100) / 100;
    }
  }
  if (has("notes")) row.notes = orNull(clean(body.notes, 2000));
  if (has("segment")) {
    if (!["warm", "past", "proposal"].includes(String(body.segment))) {
      return { error: "Pick a list: warm, past client, or proposal sent." };
    }
    row.segment = body.segment;
  }
  if (has("nextStep")) row.next_step = orNull(clean(body.nextStep, 300));
  if (has("meetingBooked")) row.meeting_booked = body.meetingBooked === true;
  if (has("paid")) row.paid_at = body.paid === true ? new Date().toISOString() : null;
  if (has("moneyRecovered")) {
    if (body.moneyRecovered === null || body.moneyRecovered === "") row.money_recovered = null;
    else {
      const n = Number(body.moneyRecovered);
      if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return { error: "Money recovered must be a number." };
      row.money_recovered = Math.round(n * 100) / 100;
    }
  }
  if (has("replyNote")) row.reply_note = orNull(clean(body.replyNote, 2000));
  for (const [key, col] of [["lastContactAt", "last_contact_at"], ["nextFollowupAt", "next_followup_at"]] as const) {
    if (has(key)) {
      const d = cleanDate(body[key]);
      if (d === undefined) return { error: "That date looks wrong." };
      row[col] = d;
    }
  }
  if (partial && Object.keys(row).length === 0) return { error: "Nothing to update." };
  return { row };
}

export function validateFollowup(
  body: Record<string, unknown>,
  partial: boolean,
): { error: string } | { row: ClientInput } {
  const row: ClientInput = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);

  if (!partial || has("title")) {
    const title = clean(body.title, 160);
    if (!title) return { error: "Give the follow-up a short title." };
    row.title = title;
  }
  if (has("message")) row.message = orNull(clean(body.message, 2000));
  if (has("clientId")) {
    if (body.clientId === null || body.clientId === "") row.client_id = null;
    else if (isUuid(body.clientId)) row.client_id = body.clientId;
    else return { error: "That client does not exist." };
  }
  if (!partial || has("dueAt")) {
    const d = cleanDate(body.dueAt ?? new Date().toISOString());
    if (d === undefined || d === null) return { error: "That due date looks wrong." };
    row.due_at = d;
  }
  if (has("status")) {
    if (!(FOLLOWUP_STATUSES as readonly string[]).includes(String(body.status))) {
      return { error: "Pick a status: pending, done, or skipped." };
    }
    row.status = body.status;
    row.completed_at = body.status === "pending" ? null : new Date().toISOString();
  }
  if (has("channel")) {
    if (!(FOLLOWUP_CHANNELS as readonly string[]).includes(String(body.channel))) {
      return { error: "Pick a channel: email, LinkedIn, Instagram, WhatsApp, X, call, or other." };
    }
    row.channel = body.channel;
  }
  if (partial && Object.keys(row).length === 0) return { error: "Nothing to update." };
  return { row };
}

// ------------------------------------------------------------------ CRUD
export async function listCrm(userId: string): Promise<{
  clients: any[]; followups: any[]; setupNeeded: boolean;
}> {
  const [c, f] = await Promise.all([
    rest(`clients?user_id=eq.${userId}&select=*&order=next_followup_at.asc.nullslast,updated_at.desc&limit=${LIST_CLIENTS}`),
    rest(`followups?user_id=eq.${userId}&select=*&order=due_at.asc&limit=${LIST_FOLLOWUPS}`),
  ]);
  return {
    clients: c.ok ? c.rows : [],
    followups: f.ok ? f.rows : [],
    setupNeeded: c.setupNeeded || f.setupNeeded,
  };
}

async function countRows(table: string, userId: string): Promise<RestResult> {
  return rest(`${table}?user_id=eq.${userId}&select=id`, {}, { Prefer: "count=exact", Range: "0-0" });
}

const ECO_COLS = ["segment", "next_step", "meeting_booked", "paid_at", "money_recovered", "reply_note"];
function stripEco(row: ClientInput): ClientInput {
  const out = { ...row };
  for (const k of ECO_COLS) delete out[k];
  return out;
}
export async function createClient(userId: string, row: ClientInput): Promise<RestResult & { capped?: boolean }> {
  const count = await countRows("clients", userId);
  if (count.setupNeeded) return count;
  if (count.total !== null && count.total >= MAX_CLIENTS) return { ...count, ok: false, capped: true };
  const res = await rest("clients", { method: "POST", body: JSON.stringify({ ...row, user_id: userId }) },
    { Prefer: "return=representation" });
  if (!res.ok && res.setupNeeded) {
    return rest("clients", { method: "POST", body: JSON.stringify({ ...stripEco(row), user_id: userId }) },
      { Prefer: "return=representation" });
  }
  return res;
}

export async function updateClient(userId: string, id: string, row: ClientInput): Promise<RestResult> {
  const res = await rest(`clients?id=eq.${id}&user_id=eq.${userId}`,
    { method: "PATCH", body: JSON.stringify({ ...row, updated_at: new Date().toISOString() }) },
    { Prefer: "return=representation" });
  if (!res.ok && res.setupNeeded) {
    const stripped = stripEco(row);
    if (Object.keys(stripped).length === 0) return { ...res, ok: true, setupNeeded: false, rows: [{ id }] };
    return rest(`clients?id=eq.${id}&user_id=eq.${userId}`,
      { method: "PATCH", body: JSON.stringify({ ...stripped, updated_at: new Date().toISOString() }) },
      { Prefer: "return=representation" });
  }
  return res;
}

/** Stop the sequence: skip every pending follow-up for this client. */
export async function stopClientSequence(userId: string, clientId: string): Promise<void> {
  await rest(`followups?user_id=eq.${userId}&client_id=eq.${clientId}&status=eq.pending`,
    { method: "PATCH", body: JSON.stringify({ status: "skipped", completed_at: new Date().toISOString() }) });
}

export async function deleteClient(userId: string, id: string): Promise<RestResult> {
  return rest(`clients?id=eq.${id}&user_id=eq.${userId}`,
    { method: "DELETE" }, { Prefer: "return=representation" });
}

/** A follow-up may only point at a client the same user owns. */
export async function clientOwnedBy(userId: string, clientId: string): Promise<boolean> {
  const res = await rest(`clients?id=eq.${clientId}&user_id=eq.${userId}&select=id&limit=1`);
  return res.ok && res.rows.length > 0;
}

export async function createFollowup(userId: string, row: ClientInput): Promise<RestResult & { capped?: boolean }> {
  const count = await countRows("followups", userId);
  if (count.setupNeeded) return count;
  if (count.total !== null && count.total >= MAX_FOLLOWUPS) return { ...count, ok: false, capped: true };
  return rest("followups", { method: "POST", body: JSON.stringify({ ...row, user_id: userId }) },
    { Prefer: "return=representation" });
}

export async function updateFollowup(userId: string, id: string, row: ClientInput): Promise<RestResult> {
  return rest(`followups?id=eq.${id}&user_id=eq.${userId}`,
    { method: "PATCH", body: JSON.stringify(row) }, { Prefer: "return=representation" });
}

export async function deleteFollowup(userId: string, id: string): Promise<RestResult> {
  return rest(`followups?id=eq.${id}&user_id=eq.${userId}`,
    { method: "DELETE" }, { Prefer: "return=representation" });
}
