# Backend, database, security

## Is a database needed now?

**Yes, before taking money.** Three things cannot work without one:
entitlement (who paid), monthly run cap (25/month), and saved revivals.
The free diagnosis needs no database and stores nothing.

## Stack

- **Frontend/API:** Next.js on Vercel. Landing is static; only
  `/api/diagnose`, `/api/waitlist`, `/api/health`, `/api/webhooks/*` run
  server-side. Light and fast by construction.
- **Database/auth:** Supabase (Postgres + Auth). Schema in
  `supabase/migrations/20261229000001_init.sql`: profiles, entitlements,
  revivals, waitlist, usage_events.
- **Auth:** Google sign-in + email magic link via Supabase Auth.
  No passwords. Sign-in happens after payment, never before value.
- **Rate limit/cache:** Upstash Redis when configured, in-memory otherwise.

## Supabase free-tier reality (honest)

- Free tier: 500 MB database, pauses after inactivity, no daily backups.
  Fine for launch validation, not for paying customers at scale.
- Nobir already has 2 free Supabase projects (the free org limit is 2
  active projects). A Thawlo project means pausing/deleting one, using a
  second org, or going Pro ($25/mo) on one project. Decide before launch;
  do not silently create a third and expect it to run.
- Before charging seriously: Supabase Pro (no pausing, backups) and
  Vercel Pro ($20/mo, commercial use).

## Security model

- RLS enabled on every table; owner-only select policies; **no client
  write policies at all**. Writes happen only in API routes with the
  service-role key (server env only, never in the browser or repo).
- Entitlement verified server-side per request from a Supabase JWT;
  payment webhooks verified (Gumroad license API, Whop HMAC) before grant.
- Data minimization: free diagnosis not stored; saved revivals store the
  diagnosis, raw thread only on explicit opt-in.
- Encryption: TLS in transit; provider encryption at rest (Supabase/Vercel).
- Secrets only in Vercel/Supabase env stores. `.env.example` = names only.
- Turnstile bot check + per-IP rate limit + daily cap on the free route.
- Manual send only: Thawlo never messages anyone, so no account-risk
  automation surface exists.

## Setup order

1. Create/choose Supabase project, run the migration SQL.
2. Enable Google provider + email magic link in Supabase Auth.
3. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel.
4. Gumroad product + Ping URL (see `docs/payments.md`).
5. Test: free diagnosis → checkout (discount-code $0 sale) → webhook →
   entitlement row → magic-link sign-in → paid run counts against cap.

## Trial + API brain

- Trial entitlement: plan `trial`, 5 total runs, `expires_at` = +7 days,
  granted by `POST /api/trial` (one per email), enforced in `/api/diagnose`.
- Model router is env-swappable: free providers first, stronger paid model
  later by changing `*_MODEL` env vars only. The API is the brain
  (breakdown, reasoning, writing); the deterministic engine is only a
  fallback so the demo never dies.

## Phase 1 ecosystem + Instantly connector (2027-01-01)
- Migration `20270101000015_ecosystem.sql`: clients segment/next_step/meeting_booked/paid_at/money_recovered/reply_note, profiles booking_url/payment_url, api_keys (hashed), webhook_endpoints/deliveries, instantly_connections (AES-256-GCM encrypted BYO key), instantly_campaigns. Code degrades gracefully before it runs (setupNeeded notice, CRM writes strip new columns).
- Dashboard: Today due queue (complete/snooze, Gmail/Outlook compose deep links, manual send), missing-next-step warning, real funnel/money analytics; Clients segment lists (warm/past/proposal), proposal/testimonial/referral packs, They-replied mode (`POST /api/ecosystem` action reply-mode, deterministic classifier), meeting/paid markers (paid also marks won, stage replied/won/lost stops pending follow-ups + fires outbound webhook).
- Integrations: booking/payment links (profile), CSV import with preview/dedupe, personal API keys (read or read_write, revoke, last-used), outbound webhooks (HMAC SHA-256 `X-Thawlo-Signature`, events client.created/touch.due/client.replied/client.won/client.lost, test ping, delivery log).
- Public API: `GET/POST /api/v1/clients`, `GET /api/v1/due`, `POST /api/v1/clients/stage`; Bearer thawlo_ key, 120 req/min/key. Foundation for Zapier/Make/n8n, MCP later.
- Instantly BYO key: validate via API v2 `GET /campaigns?limit=1`, create DRAFT revival campaign (stop_on_reply=true, 4 steps Day 0/3/7/14) + lead, user activates/pauses from Thawlo, poll lead status syncs Replied, webhook receiver `/api/webhooks/instantly/[secret]` for Hypergrowth. User pays Instantly (API from Growth); Thawlo provides no sending. Live campaign creation untested until a real user key connects; request building/error paths mock-tested.
- Admin flags in site_settings: ecosystem_on, instantly_on, api_on (thawlo-admin Site control toggles).
