# Payments: Gumroad first, Whop second (Bangladesh seller)

Stripe and PayPal receiving are unavailable for Bangladesh-based sellers.
Both options below act as merchant of record (they handle card, tax/VAT,
and payout), so checkout is name + email + pay, and card data never
touches Thawlo.

## Recommendation

**Gumroad first.** Nobir already has Gumroad product history, payouts to a
Bangladesh local bank in BDT are reported available, and setup is minutes.
**Whop second**, once sales exist, if its marketplace/discovery or lower
fees justify the move. Paddle remains a later option (software review,
~5% + 50¢).

Verify current fees and Bangladesh payout eligibility inside each
dashboard before launch; figures below are December 2026 reports, not
live account verification.

## Gumroad

- **Fees (reported):** 10% + 50¢ per direct sale, plus card processing.
  On $49 that leaves roughly $42–43 before payout conversion.
- **Payout:** local bank BDT, reported $100 minimum balance.
- **Checkout:** product page or overlay (`gumroad.com/l/<product>` with
  overlay script). One click from Thawlo's button to name+email+pay.
  Discount codes / offer codes supported (e.g. a launch code) — but the
  $49 founding price is already the discount off $97; do not stack fake
  urgency on top.
- **License keys:** enable "generate a unique license key per sale".
  Thawlo's webhook (`/api/webhooks/gumroad`) verifies the key against
  Gumroad's API (`GUMROAD_PRODUCT_ID`) before granting entitlement,
  because Gumroad pings are unsigned.
- **Ping URL:** set in Gumroad Settings → Advanced → Ping to
  `https://<domain>/api/webhooks/gumroad`.
- **Refunds:** issue in Gumroad; the ping flips entitlement to refunded.

### Nobir does (only he can)
1. Create the product "Thawlo Founding Lifetime", price $49, license keys on.
2. Confirm payout bank details in Gumroad (never in chat).
3. Send Muse the product link + product ID.

### Muse does
1. Set `NEXT_PUBLIC_FOUNDING_URL` (checkout) and `GUMROAD_PRODUCT_ID` in Vercel env.
2. Set the Ping URL, test a $0/discount-code sale end to end, verify entitlement row + magic-link sign-in.

## Whop

- **Fees/payout (reported):** Bangladesh listed for payouts, low minimum
  withdrawal where applicable; fee depends on plan/marketplace route.
- **Checkout:** hosted checkout link, similar one-click flow; discount
  codes supported.
- **Webhook:** `/api/webhooks/whop` stub verifies HMAC-SHA256 when
  `WHOP_WEBHOOK_SECRET` is set. Confirm Whop's exact signature header
  format in the dashboard before enabling; the stub fails closed.
- **When:** after Gumroad proves demand, or if Gumroad payout fails.

### Nobir does
1. Create Whop company/product, payout details, send checkout link + webhook secret via secure entry (never chat).
### Muse does
1. Wire `NEXT_PUBLIC_FOUNDING_URL`/`WHOP_WEBHOOK_SECRET`, verify signature + entitlement on a test sale.

## Entitlement flow (both)

```
Click "Get full revival" → Gumroad/Whop checkout (name+email+pay)
  → webhook (verified) → Supabase entitlements row (email, plan, sale id)
  → buyer signs in: Google or magic link to checkout email
  → trigger links entitlement to user → 25 runs/month enforced server-side
```

No account before payment. No password ever. No client-side "paid" flag
is trusted; entitlement is checked in `/api/diagnose` from the database.

## Trial: 7 days, 5 revivals, no card

- **Default (recommended): no card upfront.** Email → trial entitlement →
  Supabase magic link → first revival in under a minute. Friction kills
  trials; the product must prove itself in the first session.
- **Alternative:** card-upfront trial through Gumroad/Whop subscription
  trial settings. Higher intent, far fewer starts. Only switch if abuse
  appears.
- **14-day trial:** considered, not chosen. 7 days with 5 revivals forces
  fast value; a longer trial mostly delays the decision. The 14-day
  money-back guarantee already covers post-purchase risk.
- **Expiry:** honest hard stop at 7 days or 5 revivals, with the founding
  $49 offer shown. No silent auto-charge (no card was taken).
- **Reminder copy:**
  - Day 2: "Your silent lead is still silent. One paste, one revival plan, under a minute. Your trial has 5 revivals."
  - Day 5: "Trial ends in 2 days. Founding is $49 once (regular $97), 14-day money-back. One revived deal pays for it many times over."
