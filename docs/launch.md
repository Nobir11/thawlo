# Launch plan: trial value, pricing, SEO, distribution

## Pricing ladder (value first, no compromise)

| Offer | Price | What | Why it exists |
|---|---|---|---|
| Free diagnosis | $0 | 1 instant diagnosis, no sign-up | Proof before any ask |
| 7-day trial | $0, no card | 5 full revivals, full stack | Become indispensable in a week |
| 14-day sprint | $29 once | 15 revivals, full stack, $29 credited toward founding if upgraded within 14 days | Paid proof for the cautious |
| Founding lifetime | $49 once (regular $97) | 25 runs/month for life, 25 spots | Main offer. One revived deal pays for it many times over |
| Monthly | $19/mo | 25 runs/month | For those who prefer rent over own |

14-day money-back guarantee on every paid plan, unconditional.
No fake counts, no fake testimonials, no invented results. Ever.

## Trial designed to be un-leavable in 7 days

The trial fails if day 7 feels like day 1. It must produce a result:

- **Minute 1:** first revival plan from their real silent thread. Not a
  tutorial, not a sample. Their ghost, diagnosed.
- **Day 0 value stack unlocked:** diagnosis + score + 3 touches +
  re-entry asset + objection replies + voice-match. Nothing held back;
  a crippled trial converts nobody.
- **Day 2 reminder:** "Your silent lead is still silent. One paste, one
  revival plan, under a minute. You have revivals left."
- **Day 3–4:** prompt to revive a second and third thread (past client,
  old proposal). Habit forms at 3 uses.
- **Day 5 reminder:** "Trial ends in 2 days. Founding is $49 once
  (regular $97), 14-day money-back. One revived deal pays for it."
- **Day 7 expiry:** honest hard stop, saved revivals stay visible
  read-only, founding offer one click away. No silent charge (no card).
- **Result framing:** every revival ends with "send touch 1 today".
  A reply received during trial is the conversion event; design copy
  around that moment, never around feature lists.

## SEO (implemented)

- Metadata, keywords, canonical, OG + Twitter cards in `app/layout.tsx`
  (`NEXT_PUBLIC_SITE_URL` env; defaults to thawlo.vercel.app).
- JSON-LD `SoftwareApplication` with real offers ($0/$29/$49/$19).
- `app/sitemap.ts`, `app/robots.ts` (API disallowed).
- Next: OG image (thermal panel screenshot), Google Search Console +
  Bing Webmaster submission once the custom domain lands.

### Keyword pages to build (one pain per page, real copy, no doorway spam)

1. `/ghosted-lead-follow-up` — "Client ghosted you after the proposal?"
2. `/proposal-follow-up-message` — templates + diagnosis demo.
3. `/client-went-silent` — what silence actually means, thaw score.
4. `/past-client-reactivation` — reactivation campaign angle.
5. `/freelancer-follow-up-scripts` — scripts with the manual-send rule.
Each page: same paste-box demo embedded, one CTA, honest guarantee.

## Distribution (order matters)

1. **Instagram first** (Nobir's audience): reel of a real anonymised
   ghosted thread thawed live, link in bio to free diagnosis.
2. **Indie Hackers:** build-in-public post, founding cohort story.
3. **Reddit:** r/freelance, r/consulting value posts (no spam; answer
   ghosting threads, link only where rules allow).
4. **Product Hunt:** after 8–10 paying customers and paid API upgrade,
   with trial + founding offer live and support ready.
5. **Directories:** BetaList, SaaSHub, AlternativeTo, Toolify-type AI
   directories (verify each is real and free before submitting).
6. **AppSumo later:** only with margins proven; lifetime deals there
   demand heavy discount and support load. Not a launch channel.
7. **SEO content:** keyword pages above, then one pain post per week
   from real (anonymised, consented) revival patterns.

## API brain upgrade trigger

Free APIs until payments arrive. After roughly 8–10 customers, move to a
stronger paid model by env swap (`*_MODEL`), announce nothing, quality
simply rises. One $49 sale funds thousands of paid runs (~$5–21/10k).
