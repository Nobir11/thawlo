import { NextResponse } from "next/server";
import crypto from "crypto";
import { verifyUser, getVoiceProfile } from "@/lib/entitlement";
import { clientIp, rateLimit, readJsonCapped } from "@/lib/security";
import { getSettings, settingOn } from "@/lib/settings";
import { validateClient, createClient, updateClient, listCrm, stopClientSequence, isUuid } from "@/lib/crm";
import {
  sb, newApiKey, cleanWebhookUrl, deliverTo, dispatchWebhook, classifyReply, messagePack,
  encryptSecret, decryptSecret, instantlyCall, buildInstantlyCampaign, revivalSteps, WEBHOOK_EVENTS,
} from "@/lib/ecosystem";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SETUP = "This part needs one database update (migration 20270101000015_ecosystem.sql) in Supabase, then refresh.";

async function owner(req: Request, write: boolean) {
  const user = await verifyUser(req);
  if (!user) return { error: NextResponse.json({ error: "Not signed in." }, { status: 401 }) };
  if (!rateLimit(`eco:${write ? "w" : "r"}:${user.id}:${clientIp(req)}`, write ? 60 : 120, 60_000)) {
    return { error: NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 }) };
  }
  return { user };
}

export async function GET(req: Request) {
  const { user, error } = await owner(req, false);
  if (error) return error;
  const settings = await getSettings();
  const [keys, hooks, deliveries, inst, campaigns] = await Promise.all([
    sb(`api_keys?user_id=eq.${user!.id}&select=id,name,key_prefix,scopes,last_used_at,revoked_at,created_at&order=created_at.desc`),
    sb(`webhook_endpoints?user_id=eq.${user!.id}&select=id,url,events,active,created_at&order=created_at.desc`),
    sb(`webhook_deliveries?user_id=eq.${user!.id}&select=id,event,status,ok,detail,created_at&order=created_at.desc&limit=10`),
    sb(`instantly_connections?user_id=eq.${user!.id}&select=workspace_label,status,last_checked_at,webhook_secret&limit=1`),
    sb(`instantly_campaigns?user_id=eq.${user!.id}&select=id,client_id,campaign_id,campaign_name,lead_email,status,last_polled_at,last_result,created_at&order=created_at.desc&limit=20`),
  ]);
  const setupNeeded = keys.setupNeeded || hooks.setupNeeded || inst.setupNeeded;
  const conn = inst.rows[0];
  return NextResponse.json({
    flags: {
      ecosystem: settingOn(settings.ecosystemOn),
      instantly: settingOn(settings.instantlyOn),
      api: settingOn(settings.apiOn),
    },
    setupNeeded,
    ...(setupNeeded ? { notice: SETUP } : {}),
    apiKeys: keys.ok ? keys.rows : [],
    webhooks: hooks.ok ? hooks.rows : [],
    deliveries: deliveries.ok ? deliveries.rows : [],
    instantly: conn
      ? { connected: true, workspace: conn.workspace_label, status: conn.status,
          lastCheckedAt: conn.last_checked_at,
          webhookUrl: `${new URL(req.url).origin}/api/webhooks/instantly/${conn.webhook_secret}` }
      : { connected: false },
    instantlyCampaigns: campaigns.ok ? campaigns.rows : [],
  });
}

export async function POST(req: Request) {
  const { user, error } = await owner(req, true);
  if (error) return error;
  const uid = user!.id;
  const body = await readJsonCapped(req, 65536);
  if (!body) return NextResponse.json({ error: "That was too long or not readable." }, { status: 400 });
  const action = String(body.action || "");
  const settings = await getSettings();
  if (!settingOn(settings.ecosystemOn)) {
    return NextResponse.json({ error: "Ecosystem tools are switched off by the admin right now." }, { status: 403 });
  }
  const profile = await getVoiceProfile(uid).catch(() => ({} as Record<string, string>));
  const links = { booking: profile.bookingUrl || "", payment: profile.paymentUrl || "" };

  // ---------------------------------------------------------- reply mode
  if (action === "reply-mode") {
    const reply = String(body.reply || "").trim().slice(0, 4000);
    if (!reply) return NextResponse.json({ error: "Paste their reply first." }, { status: 400 });
    const first = String(body.clientName || "there").trim().split(/\s+/)[0] || "there";
    return NextResponse.json({ advice: classifyReply(reply, first, links) });
  }
  if (action === "message-pack") {
    const kind = String(body.kind || "");
    if (!["proposal", "testimonial", "referral"].includes(kind)) {
      return NextResponse.json({ error: "Pick a pack: proposal, testimonial, or referral." }, { status: 400 });
    }
    const first = String(body.clientName || "there").trim().split(/\s+/)[0] || "there";
    return NextResponse.json({ pack: messagePack(kind as any, first, String(body.company || ""), links) });
  }

  // ---------------------------------------------------------- CSV import
  if (action === "import-clients") {
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 200) : [];
    if (!rows.length) return NextResponse.json({ error: "No rows to import." }, { status: 400 });
    const existing = await listCrm(uid);
    const seen = new Set(existing.clients.map((c: any) =>
      (String(c.email || "").toLowerCase() || String(c.name || "").toLowerCase())));
    let added = 0, skipped = 0;
    const errors: string[] = [];
    for (const r of rows) {
      const key = String(r?.email || "").toLowerCase() || String(r?.name || "").toLowerCase();
      if (!key || seen.has(key)) { skipped++; continue; }
      const v = validateClient(r as Record<string, unknown>, false);
      if ("error" in v) { skipped++; if (errors.length < 5) errors.push(`${r?.name || "Row"}: ${v.error}`); continue; }
      const res = await createClient(uid, v.row);
      if (res.ok && res.rows[0]) { added++; seen.add(key); }
      else { skipped++; if (errors.length < 5) errors.push(`${r?.name || "Row"}: could not save`); }
    }
    return NextResponse.json({ added, skipped, errors });
  }

  // ---------------------------------------------------------- API keys
  if (action === "create-api-key") {
    if (!settingOn(settings.apiOn)) return NextResponse.json({ error: "API keys are switched off by the admin." }, { status: 403 });
    const scopes = body.scopes === "read_write" ? "read_write" : "read";
    const name = String(body.name || "My API key").trim().slice(0, 80) || "My API key";
    const { key, hash, prefix } = newApiKey();
    const res = await sb("api_keys", { method: "POST",
      body: JSON.stringify({ user_id: uid, name, key_hash: hash, key_prefix: prefix, scopes }) },
      { Prefer: "return=representation" });
    if (res.setupNeeded) return NextResponse.json({ error: SETUP, setupNeeded: true }, { status: 503 });
    if (!res.ok) return NextResponse.json({ error: "Could not create the key. Try again." }, { status: 502 });
    return NextResponse.json({ key, id: res.rows[0]?.id, note: "Copy it now. Thawlo only keeps a hashed copy and cannot show it again." });
  }
  if (action === "revoke-api-key") {
    if (!isUuid(body.id)) return NextResponse.json({ error: "That key does not exist." }, { status: 400 });
    const res = await sb(`api_keys?id=eq.${body.id}&user_id=eq.${uid}`, { method: "PATCH",
      body: JSON.stringify({ revoked_at: new Date().toISOString() }) }, { Prefer: "return=representation" });
    if (!res.ok || !res.rows[0]) return NextResponse.json({ error: "That key does not exist." }, { status: 404 });
    return NextResponse.json({ ok: true });
  }

  // ---------------------------------------------------------- webhooks
  if (action === "create-webhook") {
    const url = cleanWebhookUrl(body.url);
    if (!url) return NextResponse.json({ error: "Paste a full https webhook link (Zapier, Make, or n8n gives you one)." }, { status: 400 });
    const events = (Array.isArray(body.events) ? body.events : [...WEBHOOK_EVENTS])
      .filter((e: string) => (WEBHOOK_EVENTS as readonly string[]).includes(e));
    if (!events.length) return NextResponse.json({ error: "Pick at least one event." }, { status: 400 });
    const secret = "whsec_" + crypto.randomBytes(18).toString("base64url");
    const res = await sb("webhook_endpoints", { method: "POST",
      body: JSON.stringify({ user_id: uid, url, secret, events: events.join(",") }) },
      { Prefer: "return=representation" });
    if (res.setupNeeded) return NextResponse.json({ error: SETUP, setupNeeded: true }, { status: 503 });
    if (!res.ok) return NextResponse.json({ error: "Could not save the webhook. Try again." }, { status: 502 });
    return NextResponse.json({ id: res.rows[0]?.id, secret, note: "Signing secret shown once. Verify X-Thawlo-Signature (HMAC SHA-256 of the body)." });
  }
  if (action === "delete-webhook") {
    if (!isUuid(body.id)) return NextResponse.json({ error: "That webhook does not exist." }, { status: 400 });
    const res = await sb(`webhook_endpoints?id=eq.${body.id}&user_id=eq.${uid}`,
      { method: "DELETE" }, { Prefer: "return=representation" });
    if (!res.ok || !res.rows[0]) return NextResponse.json({ error: "That webhook does not exist." }, { status: 404 });
    return NextResponse.json({ ok: true });
  }
  if (action === "test-webhook") {
    if (!isUuid(body.id)) return NextResponse.json({ error: "That webhook does not exist." }, { status: 400 });
    const ep = await sb(`webhook_endpoints?id=eq.${body.id}&user_id=eq.${uid}&select=id,url,secret&limit=1`);
    if (!ep.ok || !ep.rows[0]) return NextResponse.json({ error: "That webhook does not exist." }, { status: 404 });
    const out = await deliverTo(ep.rows[0], uid, "client.created", { test: true, name: "Test ping from Thawlo" });
    return NextResponse.json({ ok: out.ok, detail: out.detail, status: out.status });
  }

  // ---------------------------------------------------------- Instantly
  if (action.startsWith("instantly-")) {
    if (!settingOn(settings.instantlyOn)) {
      return NextResponse.json({ error: "Instantly connect is switched off by the admin right now." }, { status: 403 });
    }
    if (action === "instantly-connect") {
      const apiKey = String(body.apiKey || "").trim();
      if (apiKey.length < 10 || apiKey.length > 300) {
        return NextResponse.json({ error: "Paste your Instantly API key. Find it in Instantly: Settings, Integrations, API Keys." }, { status: 400 });
      }
      const check = await instantlyCall(apiKey, "GET", "/campaigns?limit=1");
      if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
      const secret = crypto.randomBytes(18).toString("base64url");
      const res = await sb("instantly_connections?on_conflict=user_id", { method: "POST",
        body: JSON.stringify({ user_id: uid, api_key_enc: encryptSecret(apiKey),
          workspace_label: "Instantly workspace connected", webhook_secret: secret,
          status: "connected", last_checked_at: new Date().toISOString(), updated_at: new Date().toISOString() }) },
        { Prefer: "resolution=merge-duplicates,return=representation" });
      if (res.setupNeeded) return NextResponse.json({ error: SETUP, setupNeeded: true }, { status: 503 });
      if (!res.ok) return NextResponse.json({ error: "Key works, but Thawlo could not save it. Try again." }, { status: 502 });
      return NextResponse.json({ ok: true, webhookUrl: `${new URL(req.url).origin}/api/webhooks/instantly/${secret}` });
    }
    if (action === "instantly-disconnect") {
      const res = await sb(`instantly_connections?user_id=eq.${uid}`, { method: "DELETE" }, { Prefer: "return=representation" });
      if (res.setupNeeded) return NextResponse.json({ error: SETUP, setupNeeded: true }, { status: 503 });
      return NextResponse.json({ ok: true, note: "Disconnected. Your key was deleted from Thawlo." });
    }
    // all remaining Instantly actions need the stored key
    const connRes = await sb(`instantly_connections?user_id=eq.${uid}&select=api_key_enc&limit=1`);
    if (!connRes.ok || !connRes.rows[0]) {
      return NextResponse.json({ error: "Connect your Instantly API key first." }, { status: 400 });
    }
    let apiKey = "";
    try { apiKey = decryptSecret(connRes.rows[0].api_key_enc); } catch {
      return NextResponse.json({ error: "Saved key could not be read. Disconnect and connect again." }, { status: 500 });
    }

    if (action === "instantly-create-draft") {
      if (!isUuid(body.clientId)) return NextResponse.json({ error: "Pick a client first." }, { status: 400 });
      const crm = await listCrm(uid);
      const client = crm.clients.find((c: any) => c.id === body.clientId);
      if (!client) return NextResponse.json({ error: "That client does not exist." }, { status: 404 });
      if (!client.email) return NextResponse.json({ error: "Add this client's email first. Instantly sends to email only." }, { status: 400 });
      const first = String(client.name).trim().split(/\s+/)[0];
      const payload = buildInstantlyCampaign(`Thawlo revival — ${client.name}`,
        revivalSteps(first, client.company || "", links));
      const created = await instantlyCall(apiKey, "POST", "/campaigns", payload);
      if (!created.ok) return NextResponse.json({ error: created.error }, { status: 400 });
      const campaignId = created.data?.id || created.data?.campaign_id || null;
      if (!campaignId) {
        return NextResponse.json({ error: "Instantly answered but gave no campaign id. Check Instantly before trying again, a draft may exist there." }, { status: 502 });
      }
      const lead = await instantlyCall(apiKey, "POST", "/leads", {
        email: client.email, first_name: first, company_name: client.company || undefined,
        campaign: campaignId,
      });
      const saved = await sb("instantly_campaigns", { method: "POST",
        body: JSON.stringify({ user_id: uid, client_id: client.id, campaign_id: campaignId,
          campaign_name: payload.name, lead_email: client.email,
          status: lead.ok ? "draft" : "draft-lead-failed",
          last_result: lead.ok ? "Draft created in Instantly, lead added. Not sending yet." : `Draft created, lead failed: ${lead.error}` }) },
        { Prefer: "return=representation" });
      return NextResponse.json({ ok: true, campaignId, leadOk: lead.ok,
        note: lead.ok ? "Draft created in your Instantly. Nothing sends until you press Activate here."
                      : `Draft created, but the lead was not added: ${lead.error}`,
        record: saved.rows[0] || null });
    }
    if (action === "instantly-activate" || action === "instantly-pause") {
      if (!isUuid(body.recordId)) return NextResponse.json({ error: "That campaign record does not exist." }, { status: 400 });
      const rec = await sb(`instantly_campaigns?id=eq.${body.recordId}&user_id=eq.${uid}&select=*&limit=1`);
      if (!rec.ok || !rec.rows[0]?.campaign_id) return NextResponse.json({ error: "That campaign record does not exist." }, { status: 404 });
      const verb = action === "instantly-activate" ? "activate" : "pause";
      const out = await instantlyCall(apiKey, "POST", `/campaigns/${encodeURIComponent(rec.rows[0].campaign_id)}/${verb}`);
      if (!out.ok) return NextResponse.json({ error: out.error }, { status: 400 });
      await sb(`instantly_campaigns?id=eq.${body.recordId}&user_id=eq.${uid}`, { method: "PATCH",
        body: JSON.stringify({ status: verb === "activate" ? "active" : "paused",
          last_result: verb === "activate" ? "Activated in Instantly. Stops on reply." : "Paused in Instantly.",
          updated_at: new Date().toISOString() }) });
      return NextResponse.json({ ok: true, status: verb === "activate" ? "active" : "paused" });
    }
    if (action === "instantly-poll") {
      const recs = await sb(`instantly_campaigns?user_id=eq.${uid}&select=*&order=created_at.desc&limit=20`);
      if (!recs.ok) return NextResponse.json({ error: "Could not load campaign records." }, { status: 502 });
      let replied = 0, checked = 0;
      for (const rec of recs.rows) {
        if (!rec.campaign_id || !rec.lead_email) continue;
        checked++;
        const out = await instantlyCall(apiKey, "GET",
          `/leads?campaign=${encodeURIComponent(rec.campaign_id)}&search=${encodeURIComponent(rec.lead_email)}&limit=5`);
        let result = out.ok ? "Checked, no reply yet." : out.error;
        const items: any[] = Array.isArray(out.data?.items) ? out.data.items : Array.isArray(out.data) ? out.data : [];
        const lead = items.find((l: any) => String(l.email || "").toLowerCase() === String(rec.lead_email).toLowerCase());
        const statusText = JSON.stringify(lead?.status ?? lead?.lead_status ?? lead?.reply_count ?? "").toLowerCase();
        if (out.ok && lead && (/replied|interested|meeting/.test(statusText) || Number(lead.reply_count || 0) > 0)) {
          replied++;
          result = "Reply found in Instantly. Client marked replied, Thawlo follow-ups stopped.";
          if (rec.client_id) {
            await updateClient(uid, rec.client_id, { stage: "replied" });
            await stopClientSequence(uid, rec.client_id);
            dispatchWebhook(uid, "client.replied", { clientId: rec.client_id, via: "instantly" }).catch(() => {});
          }
        }
        await sb(`instantly_campaigns?id=eq.${rec.id}&user_id=eq.${uid}`, { method: "PATCH",
          body: JSON.stringify({ last_polled_at: new Date().toISOString(), last_result: result.slice(0, 500),
            updated_at: new Date().toISOString() }) });
      }
      return NextResponse.json({ ok: true, checked, replied });
    }
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
