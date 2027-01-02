# Thawlo AI brain

How the diagnosis thinks, which AI providers it can call, how to give it
keys, and how it learns from real replies. Plain version first, details
after.

## The short version

- One playbook (`lib/ai-playbook.ts`) tells every AI the same rules:
  evidence only from the pasted thread, match the user's voice, Day 0 /
  Day 3 / Day 8 messages, no spam, no guilt, honest low score with a
  let-go path, simple words, JSON only.
- One router (`lib/providers.ts`) tries providers in a fixed order. The
  first one that answers with valid JSON wins. If all fail, or no key is
  set at all, the built-in rule-based answer (`lib/deterministic.ts`)
  replies instead. The user always gets a result.
- One learning loop (`lib/outcome-learning.ts`): when a user marks a
  client "replied" or "closed" in the dashboard, that outcome is stored.
  Future scores for that user get a small nudge (max +/-10) toward how
  their clients really behave. This is calibration, not model training.

## Brain categories (2027-01-02)

Numbered, top is best. Category comes from the real entitlement on the
server, never from the browser: premium (monthly / founding / owner) =
**Category 1**, 7-day trial (full access) = **Category 3**, free check
with no login = **Category 4**. **Category 2** is the premium fallback
chain of next-best strong models. Fallback goes down only:
premium 1 -> 2 -> 3 -> 4 -> rule-based; trial 3 -> 4 -> rule-based;
free 4 -> rule-based. A provider failure, timeout, or invalid JSON moves
to the next provider, then the next category. The diagnose response
carries `category` and `engine` (provider name, `cache`, or
`deterministic`); the page shows "Category N brain" only when a provider
really ran.

| Category | Who | First models (defaults) | Token budget |
|----------|-----|-------------------------|--------------|
| 1 | Premium paid | Groq llama-3.3-70b, Gemini 2.5 Flash, OpenRouter llama-3.3-70b free, Cloudflare llama-3.3-70b, Cohere command-r-plus, GLM-4-plus, Mistral Large | 1400 |
| 2 | Premium fallback | Cohere command-r, GLM-4-air, Mistral Medium, then Category 1 providers again in fallback order | 1200 |
| 3 | 7-day trial | Gemini 2.5 Flash-Lite, Mistral Small, Cohere command-r7b, GLM-4-flash, Groq llama-3.1-8b | 1000 |
| 4 | Free check | Groq llama-3.1-8b-instant, Gemini 2.5 Flash-Lite, Cohere command-r7b, GLM-4-flash, Mistral Small | 850 |

Model override per category: `<NAME>_MODEL_CAT<n>` (for example
`GROQ_MODEL_CAT1`). Plain `<NAME>_MODEL` still overrides Category 1.
Every category gets the same rubric plus code-checked signals (days
silent, who wrote last, unanswered question, price named, warm/delay
words, clear-no flag, rule-score anchor) injected into the prompt, so
the smallest Category 4 model starts from facts. Category 4 uses a
compact prompt; Category 1/2 add premium depth rules. This is prompt
and playbook personalization, not weight training; no provider here is
fine-tuned by Thawlo.

**Key truth (last verified 2026-12-30):** only `CLOUDFLARE_ACCOUNT_ID`
was present in Vercel Production. `GROQ_API_KEY`, `GEMINI_API_KEY`,
`OPENROUTER_API_KEY`, `COHERE_API_KEY`, `GLM_API_KEY`,
`MISTRAL_API_KEY`, and `CLOUDFLARE_API_TOKEN` were missing, so live
answers are the rule-based engine until keys are pasted and the site is
redeployed. Categories then activate automatically, no code change.

## Provider order and env names

Tried top to bottom. Set any subset; unset providers are skipped.

| # | Provider | Env name(s) | Optional model override | Default model |
|---|----------|-------------|------------------------|---------------|
| 1 | Groq | `GROQ_API_KEY` | `GROQ_MODEL` | `llama-3.3-70b-versatile` |
| 2 | Gemini | `GEMINI_API_KEY` | `GEMINI_MODEL` | `gemini-2.5-flash` |
| 3 | OpenRouter | `OPENROUTER_API_KEY` | `OPENROUTER_MODEL` | `meta-llama/llama-3.3-70b-instruct:free` |
| 4 | Cohere | `COHERE_API_KEY` | `COHERE_MODEL` | `command-r7b-12-2024` |
| 5 | GLM (Zhipu) | `GLM_API_KEY` or `ZHIPU_API_KEY` | `GLM_MODEL` | `glm-4-flash` |
| 6 | Mistral | `MISTRAL_API_KEY` | `MISTRAL_MODEL` | `mistral-small-latest` |
| 7 | Cloudflare Workers AI | `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` | `CLOUDFLARE_MODEL` | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` |

Groq, OpenRouter, GLM, and Mistral are called through their
OpenAI-compatible chat endpoints. Gemini, Cohere, and Cloudflare use
their own request shapes. All of that lives in `lib/providers.ts`.

Safety rails in the router:

- Per-provider timeout 15s (`AI_PROVIDER_TIMEOUT_MS`), whole chain 50s
  (`AI_TOTAL_TIMEOUT_MS`), then the rule-based answer.
- A provider that fails 3 times in a row is skipped for 60 seconds.
- The reply must parse as JSON with a score and exactly 3 messages, or
  the next provider is tried. Spam phrases ("just checking in",
  "bumping this", fake "spots left") reject the whole reply.
- Day labels are forced to Day 0 / Day 3 / Day 8. Signals
  (days silent, who wrote last, price named) always come from the
  rule-based read, never from the model grading itself.
- A model score more than 35 points from the rule-based read is pulled
  back. A clear "not interested / stop / went with someone else" in the
  thread caps the score at 12, whatever the model said.
- Keys are read from env only. No key is in the code, and
  `configuredProviders()` exposes names only, never values.

## How Nobir pastes keys in Vercel

1. Open vercel.com, open the **thawlo** project.
2. Top menu: **Settings**. Left menu: **Environment Variables**.
3. For each key you have: **Key** = the env name from the table above
   (for example `GROQ_API_KEY`), **Value** = paste the key. Leave the
   environments ticked as Production and Preview. Click **Save**.
4. Never name a key `NEXT_PUBLIC_...`. That prefix ships the value to
   every visitor's browser. These keys must stay server-only.
5. After saving, redeploy so the new values load: **Deployments** tab,
   open the latest deployment, **...** menu, **Redeploy**. (Saving a
   variable does not change the already-running site.)
6. Check: paste a sample thread on the site and run a check. The
   response of `/api/diagnose` carries `source: "llm"` and
   `provider: "groq"` (or whichever answered first). `source:
   "deterministic"` with keys set means every provider failed or timed
   out; the page shows "The AI is busy right now" in that case.
7. Start with one or two free keys (Groq and Gemini are the usual
   first pair). Add more only as backup. Order is fixed in code, so a
   key added lower in the table only runs when everything above it
   fails. That is deliberate: free and fast first, paid last.

Local dev: copy `.env.example` to `.env.local` and fill values there.
`.env.local` is git-ignored; never commit a real key.

Privacy note: when a key is set, the pasted thread is sent to that
provider to write the answer. With no keys set, nothing leaves the
server and the rule-based answer runs. Keep the privacy page honest
about whichever mode production runs in.

## The playbook (what the AI is told)

`lib/ai-playbook.ts` holds `THAWLO_SYSTEM_PROMPT`, `buildUserPrompt`,
and `DIAGNOSIS_JSON_SCHEMA`. Every provider sends the same prompt.

- **Evidence only from the thread.** Bracketed notes (`[My offer]`,
  `[Extra context]`, `[My voice sample]`) are user context, never
  evidence. No invented names, prices, dates, results, or discounts.
- **Honest score.** Chance of a reply in 2 weeks, not chance of a sale.
  Bands: 70+ warm, 45-69 worth 3 messages, 25-44 try once or twice then
  let go, under 25 say so plainly. A clear no scores 12 or lower and
  the later messages read "Do not send."
- **Timing.** Day 0: one specific useful point, one-word reply.
  Day 3: something new and helpful (the one-page note), never a
  reminder, never claiming a file exists that does not. Day 8: polite
  close with an easy "later" and an easy "no". Then stop; no 4th chase.
- **Voice match.** Messages copy the user's greeting, length, formality,
  sign-off, and language from the thread or voice sample. Emoji only if
  the user already used emoji.
- **No spam, no guilt.** No "just checking in", no bumping, no fake
  deadlines or scarcity, no making the client feel bad. The user sends
  every message himself, by hand.
- **Objection replies.** 3 likely client replies grounded in the thread
  (price, timing, partner/team first), each answered calmly with a
  smaller next step. No invented discounts or guarantees.
- **Simple words.** No revival/diagnosis/sequence/pipeline language in
  anything the user or client reads. No em dashes.
- **JSON only.** One object matching the schema; the router validates
  and merges it against the rule-based fallback field by field.

## The learning loop

1. User runs a check while signed in. The revival is saved with its
   score, verdict, signals, and `_meta` (source, provider, base score).
2. User marks it in the dashboard: draft -> sent -> **replied** or
   **closed**. That status already existed; marking is unchanged.
3. On each real status change, `PATCH /api/revivals` also appends a row
   to `outcome_events` (predicted score + signals + outcome), if that
   table exists. Before the migration runs, this silently no-ops.
4. On the next signed-in check, `/api/diagnose` reads the user's past
   outcomes (outcome_events first, revivals status as fallback) and
   nudges the new score. The nudge is applied after the shared cache,
   so the cache stays user-neutral. Anonymous checks are never nudged.

The math (`computeCalibration` in `lib/outcome-learning.ts`):

```
residual   = observed reply rate - average predicted chance
adjustment = clamp(round(residual * 20 * n / (n + 8)), -10, +10)
```

- Only `replied` vs `closed` count. `sent` is not an outcome yet.
- Under 3 resolved outcomes, adjustment is 0. The `n/(n+8)` shrinkage
  means 10 outcomes move the score by about 2 points for a 20-point
  prediction miss; it takes a long, consistent history to reach +/-10.
- Outcomes older than ~6 months count half (180-day half-life).
- The result carries `scoreAdjustment` and `calibrationSamples`, so the
  saved row shows exactly how much learning moved the score.

Optional migration: `supabase/migrations/20261230000007_outcome_events.sql`.
Run it once in the Supabase SQL Editor (thawlo project). It is
idempotent, RLS-on, service-role only, and stores no raw thread text.
Everything works without it; it only makes the outcome history richer
(one row per change, with predicted score and signals attached) and
ready to train on later.

## Honest limits

- **No model is trained.** No fine-tuning, no weights change, no
  provider learns from Thawlo data through this code. The only learning
  is the per-user score nudge above, plus the stored dataset.
- **Small numbers lie.** A user with 4 outcomes has noise, not a
  pattern. Shrinkage and the +/-10 cap exist for exactly this reason.
- **"Closed" is fuzzy.** It can mean "they said no", "no reply after
  Day 8", or "I gave up early". All three count as not-replied here.
  If users close early often, their scores drift down unfairly; the cap
  limits the damage.
- **Selection bias.** Users mark outcomes for clients they remember.
  Replied clients are more likely to be marked than silent ones, so
  reply rates read high. The residual method softens this (it compares
  against what scores predicted), but does not remove it.
- **Per-user only.** One user's outcomes never change another user's
  score, and never change the messages, only the number and, when a
  band is crossed, the verdict line.
- **The dataset is the asset.** `outcome_events` rows (predicted score,
  signals, outcome) are the trainable structure. With a few thousand
  honest rows, a future step could fit a real scoring model or pick
  better prompts per signal pattern. Until then, claiming "AI that
  learns" beyond this calibration would not be true.
