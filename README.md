# Thawlo

AI agent that revives ghosted warm leads and stalled deals. Paste a silent DM/email thread, get a stall diagnosis with evidence, a thaw score (0–100), a 3-touch revival sequence, a re-entry asset, and objection replies. **Manual send only** — Thawlo never messages anyone for you.

- Free diagnosis demo (no sign-up)
- Founding lifetime: **$49 once** (regular $97), 25 runs/month, 25 spots total, 14-day money-back guarantee
- 7-day free trial: 5 full revivals, no card · 14-day sprint: **$29 once** (credited toward founding)
- Monthly: **$19/month**, 25 runs/month
- Launch/SEO/trial-value plan: `docs/launch.md`
- Owner: Nobir Hossen · GitHub: Nobir11 · Sold via Instagram link

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run build      # full server build (default)
npm start
```

**Zero env vars works.** With no LLM key set, `/api/diagnose` returns the instant deterministic (rule-based) diagnosis. Add any provider key to upgrade to full AI diagnosis.

## Deploy: GitHub + Vercel (primary)

1. Create the GitHub repo `thawlo` under **Nobir11** and push this code to `main`.
2. In Vercel: **Add New… → Project → Import Git Repository → `Nobir11/thawlo`**.
3. Framework preset: **Next.js** (auto-detected; `vercel.json` also pins it and region `sin1` Singapore). Root directory: `./`. No build-command overrides.
4. Add env vars (below) under **Settings → Environment Variables**, or deploy first with none and add them after — the deterministic fallback keeps the demo live either way.
5. **Deploy.** You get a live `*.vercel.app` link. Every push to `main` auto-deploys; pull requests get preview deployments.
6. Custom domain later: **Settings → Domains → Add**, then point DNS as Vercel instructs (Cloudflare DNS in front if you want Turnstile/WAF rules).

> Commercial use needs **Vercel Pro** ($20/mo). Hobby is non-commercial and pauses when over quota.

### Environment variables

Names only live in `.env.example`; real values go in Vercel, never in git.

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` (+ optional `GEMINI_MODEL`) | Gemini provider |
| `OPENROUTER_API_KEY` (+ `OPENROUTER_MODEL`) | OpenRouter provider |
| `GROQ_API_KEY` (+ `GROQ_MODEL`) | Groq provider (tried first) |
| `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` (+ `CLOUDFLARE_MODEL`) | Cloudflare Workers AI |
| `DAILY_RUN_CAP` | Hard daily diagnosis cap (default 500). Over cap = honest queue/waitlist response + instant pre-diagnosis |
| `RATE_LIMIT_PER_HOUR` | Per-IP free limit (default 3/hour) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Shared rate limit, input-hash cache, daily counter across instances |
| `TURNSTILE_SECRET_KEY` / `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare Turnstile bot check (skipped when unset) |
| `NEXT_PUBLIC_FOUNDING_URL` / `NEXT_PUBLIC_MONTHLY_URL` | Checkout links (Gumroad/Paddle). Unset = mailto fallback |
| `FOUNDING_REMAINING` | Real remaining founding spots. Unset = page shows the 25-spot cap only, never a fake count |
| `WAITLIST_WEBHOOK_URL` | Waitlist capture endpoint. Unset = honest "not connected" state |
| `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`, `APP_URL` | Queue-ready wiring (see below) |

## Architecture

```
Instagram link → Vercel CDN (static landing page)
  → POST /api/diagnose
      validate → Turnstile (if configured) → per-IP rate limit
      → SHA-256 input-hash cache hit? return instantly
      → daily run cap hit? 202 + queue/waitlist shape + deterministic pre-diagnosis
      → LLM router: Groq → Gemini → OpenRouter → Cloudflare
          per-provider circuit breaker (3 failures = open 60s) + 25s timeout
      → all providers down / no keys: deterministic diagnosis
  → result rendered: score ring, evidence, 3 touches, asset, objections
```

- `app/page.tsx` — landing page ("thermal instrument" design: obsidian, ice = frozen, orange = action only, amber = warming, lime = revived, pink = objections).
- `components/Demo.tsx` — paste box, sample thread, result rendering, queue/waitlist states, in-browser fallback.
- `lib/deterministic.ts` — rule-based diagnosis (days silent, last sender, unanswered question, price mention, warmth/deferral language). Runs server-side as fallback and client-side in demo mode.
- `lib/providers.ts` — provider router + circuit breakers + strict JSON coercion.
- `lib/store.ts` — rate limit / cache / daily counter: Upstash Redis REST when configured, in-memory otherwise.
- `app/api/waitlist` — forwards to `WAITLIST_WEBHOOK_URL`; honest 501 when unset.
- `app/api/health` — config sanity check (booleans only, no secrets).

### Queue (ready, not faked)

When `DAILY_RUN_CAP` is hit, the API returns `202` with
`{ status: "queued" | "waitlist", queue: { position, etaMinutes }, result: <deterministic pre-diagnosis> }`.
`status` is `"queued"` only when `QSTASH_TOKEN` is set. To make the queue real, add a worker route (e.g. `app/api/diagnose/worker`) verified with the QStash signing keys, publish jobs to it from the admission path, and store results (Supabase) keyed by input hash for polling. Until that worker exists, the UI shows the pre-diagnosis plus waitlist capture — it never claims a job was enqueued.

## Honest scale limits

Free LLM APIs **cannot** serve 10,000 simultaneous runs. Combined free tiers (Groq, OpenRouter `:free`, Cloudflare Workers AI, Gemini free) realistically give **~1,500–2,500 runs/day at ~50–70 runs/min**. A 10k spike on free tiers means hours of queue and exhausted daily caps.

The design above survives a spike anyway: static page for all 10k, instant deterministic pre-diagnosis for everyone, cache for duplicate/sample inputs, rate limits, a hard daily cap, and an honest queue/waitlist instead of errors.

Paid math: at ~2,500 input / 600 output tokens per run, 10,000 runs cost roughly **$5–$21** depending on provider (small fast models at the low end). Budget $15–30 of paid credit across 2–3 providers before a launch push, and request limit increases early — tokens-per-minute, not requests-per-minute, is usually the binding constraint.

Suggested production add-ons before charging: Supabase Pro ($25/mo, entitlements + results), Upstash Redis/QStash pay-as-you-go with budget caps, Cloudflare DNS + Turnstile + one WAF rate rule on `/api/diagnose`, PostHog + Sentry free tiers (mask paste-box inputs; no session replay on the demo).

## Funnel (zero friction)

Paste thread → free diagnosis instantly (no sign-up, no fields) → one click
"Get full revival" → Gumroad/Whop checkout (name + email + pay) → sign in
after payment with Google or magic link. No account before value, no
password ever, manual send only.

## Backend / database / security

See `docs/backend.md`. Short version: a database **is** needed before taking
money (entitlement, 25/month cap, saved revivals). Supabase schema with RLS
is in `supabase/migrations/`. Free diagnosis stores nothing. Note the free
org limit: Nobir already has 2 free Supabase projects, so Thawlo needs a
pause/second org/Pro decision before launch.

## Payments (Bangladesh)

Stripe is unavailable for Bangladesh businesses. Options:

- **Paddle** — merchant of record (handles VAT/tax), ~5% + 50¢, software review required, payouts via wire/Payoneer. Best primary for $19/mo + $49 lifetime later. Apply early; review takes time.
- **Gumroad (recommended first)** — fastest start, merchant of record, ~10% + 50¢ + processing, BDT local-bank payouts. Webhook at `/api/webhooks/gumroad` verifies license keys. Full guide: `docs/payments.md`.
- **Whop (second)** — optional marketplace route; webhook stub at `/api/webhooks/whop`, HMAC-verified when `WHOP_WEBHOOK_SECRET` is set. See `docs/payments.md`.

Verify entitlements server-side from payment webhooks (into Supabase). Never trust a client-side "paid" flag.

## Privacy

- Threads are used only to produce the diagnosis. No selling, no training by us. Users can redact names before pasting.
- **Free-tier caveat:** some free AI providers (notably Gemini's free tier) may use submitted content to improve their products under their terms. For real client threads, prefer paid provider routes with no-training terms, and say so plainly to users.
- Manual send only: Thawlo drafts; the user edits and sends from their own account. No automated outreach, no account-risk blasting.
- Secrets live only in host env stores. `.env.example` carries names only.

## GitHub Pages (optional static mirror)

`NEXT_PUBLIC_STATIC_EXPORT=1 npm run build` produces a static export in `out/` with `basePath: /thawlo`. `.github/workflows/pages.yml` deploys it on push to `main` (enable Pages → GitHub Actions in repo settings first). **Pages is static: `/api/diagnose` cannot run there.** The demo detects this and runs the deterministic diagnosis in the browser, labelled demo mode. Vercel remains the real deployment; custom domain can point at either later.

## CI

`.github/workflows/ci.yml`: `npm ci` → typecheck → build on push/PR to `main`.

## Trial + API brain plan

- **7-day free trial:** 5 full revivals, no card upfront, magic-link sign-in
  (`POST /api/trial`, env-gated on Supabase). Founding $49 once stays the main
  offer; 14-day money-back guarantee stays. Trial expiry is honest: after
  7 days or 5 revivals, paid access is required. Reminder copy (day 2 / day 5)
  is in `docs/payments.md`. No fake trial stats anywhere.
- **API is the brain:** diagnosis breakdown, reasoning, and writing quality
  come from the model. Start on free APIs (router: Groq → Gemini →
  OpenRouter → Cloudflare, deterministic fallback). When payments arrive
  (after roughly 8–10 customers), swap in a stronger paid model by env only
  (`GROQ_MODEL` / `GEMINI_MODEL` / `OPENROUTER_MODEL`) — no code change.
  Paid math: ~$5–21 per 10,000 runs, so one $49 sale funds thousands of runs.
