# Thawlo email branding: Supabase templates + custom SMTP

Goal: every auth email (confirm, reset, magic link, invite) looks like
Thawlo, comes from a Thawlo address, and lands in the inbox, not spam.

Two separate jobs. Do them in this order:

1. **Templates** (body + subject). Can be done today, no domain needed.
2. **Custom SMTP** (sender name/address + deliverability). Needs a domain
   Thawlo owns, with DNS control. Until this is done, emails still come
   from Supabase's default sender. That is honest and normal for testing,
   but it is not launch-ready: the built-in sender has a very low hourly
   limit, is meant for testing/team addresses, and looks unbranded in the
   inbox list even with perfect templates.

---

## 1. Paste the branded templates

Files live in `docs/email-templates/`. Each file also carries its subject
in a comment at the top.

| Supabase template | File | Subject to paste |
|---|---|---|
| Confirm signup | `docs/email-templates/confirm.html` | `Confirm your Thawlo account` |
| Reset password | `docs/email-templates/reset-password.html` | `Reset your Thawlo password` |
| Magic link | `docs/email-templates/magic-link.html` | `Your Thawlo sign-in link` |
| Invite user | `docs/email-templates/invite.html` | `You are invited to Thawlo` |

Steps, once per template:

1. Open the Supabase dashboard for the Thawlo project.
2. Go to **Authentication > Email Templates**.
   (If your dashboard labels differ, look under **Authentication > Emails >
   Templates**.)
3. Pick the template from the list (for example **Confirm signup**).
4. Set the **Subject** field to the subject in the table above.
5. Open the matching `.html` file, copy the **whole file**, and paste it
   into the template body / HTML editor, replacing everything there.
6. Do not edit `{{ .ConfirmationURL }}`. It appears in the button, the
   fallback link, and the Outlook button. Supabase replaces it with the
   real one-time link when the email is sent. If the editor offers a
   visual mode, stay in HTML/source mode so nothing gets rewritten.
7. Click **Save**.
8. Repeat for the other three templates.

Notes:

- The templates use no external images, fonts, or scripts, so nothing can
  break or be blocked. The wordmark is text; the ice/amber/orange bar is
  plain table cells. Dark thermal styling matches the site
  (`#05070a` background, `#0d1117` panel, ice `#7dd8f0`, amber `#ffb020`,
  thaw orange `#ff5c1c` button).
- Copy says links "work once and expire soon" on purpose. The real expiry
  is whatever is set in Auth settings. If you change the expiry there,
  update this wording to match; never promise a longer window than the
  setting gives.
- **Invite user** is ready but there is no invite flow in the app yet.
  Pasting the template is harmless; sending invites needs a flow first.
- **Change email address** and **Reauthentication** templates were not
  created. Leave them at the Supabase default for now. If email change is
  ever enabled in the app, copy this same shell for it before launch.
- Support wording in every template is "just reply to this email". That
  is only true once the sender address in step 2 is a monitored inbox or
  forwards to one. No personal email address appears in any template.

Before pasting, also check **Authentication > URL Configuration**:

- **Site URL**: the live site, currently `https://thawlo.vercel.app`.
  Change it the day a custom domain goes live.
- **Redirect URLs**: must include `https://thawlo.vercel.app/auth/callback`
  (and `http://localhost:3000/auth/callback` for local testing). The
  `{{ .ConfirmationURL }}` links are built from these settings; if the
  callback is missing, buttons in emails will fail.

---

## 2. Custom SMTP with a Thawlo sender (Resend example)

This is what makes the inbox show **From: Thawlo <hello@thawlo.com>**
instead of the Supabase default sender. Any SMTP provider works the same
way (Resend, Postmark, Amazon SES, Mailgun). Resend is the example below.

Prerequisite, honestly: **Thawlo must own the domain first** (for example
`thawlo.com`) and control its DNS. Do not set `hello@thawlo.com` as the
sender before that. Sending from a domain you do not own fails SPF/DKIM
and lands in spam or bounces.

### 2a. Verify the domain in Resend

1. Create a Resend account (sign-up is the owner's step, never automated).
2. In Resend, go to **Domains > Add Domain** and enter the domain, e.g.
   `thawlo.com`.
3. Resend shows DNS records to add at the domain registrar / DNS host.
   Add them exactly as shown. Typically:
   - **DKIM**: a TXT record (proves the email really came from you).
   - **SPF**: an MX + TXT record on a `send` subdomain (lists who may
     send for the domain).
   - **DMARC**: add a TXT record at `_dmarc` yourself if Resend does not
     provide one, starting gentle, for example
     `v=DMARC1; p=none; rua=mailto:hello@thawlo.com`. After a few weeks of
     clean reports, tighten to `p=quarantine`.
4. Wait for Resend to show the domain as **Verified**. DNS can take
   minutes to a few hours.
5. In Resend, go to **API Keys > Create API Key**, give it sending access
   for this domain, and copy the key. It is shown once. Treat it like a
   password: it goes only into the Supabase SMTP password field below,
   never into code, git, or chat.

### 2b. Make replies reach a human

Resend sends mail; it does not receive it. The templates say "reply to
this email", so `hello@thawlo.com` must land in a real, monitored inbox:

- Easiest: email forwarding at the DNS host (for example Cloudflare Email
  Routing) from `hello@thawlo.com` to the monitored inbox, or a real
  mailbox (Google Workspace, Zoho, etc.) on the domain.
- Test it: send an email to `hello@thawlo.com` from a personal address
  and confirm it arrives and can be answered.
- Never print a personal email address in templates or on the site to
  work around this. The public address is the domain address only.

### 2c. Point Supabase at the SMTP server

1. In the Supabase dashboard, go to **Authentication > SMTP Settings**.
   (If labels differ: **Authentication > Emails > SMTP Settings**, or
   **Project Settings > Authentication > SMTP Settings**.)
2. Turn on **Enable Custom SMTP** and fill in:
   - **Sender email**: `hello@thawlo.com`
   - **Sender name**: `Thawlo`
   - **Host**: `smtp.resend.com`
   - **Port**: `465` (SSL). `587` also works if 465 is blocked.
   - **Username**: `resend`
   - **Password**: the Resend API key from step 2a.
3. Click **Save**.
4. Send a real test: sign up with a fresh test address, then also test
   **Forgot password** and **magic link** from `/login`. For each email,
   check:
   - From shows **Thawlo <hello@thawlo.com>**.
   - It lands in the inbox, not spam (test Gmail and Outlook if possible).
   - In Gmail, open "Show original" and confirm **SPF: PASS**,
     **DKIM: PASS**, **DMARC: PASS**.
   - The button and the fallback link both open the site and sign in.
   - Replying to the email reaches the monitored inbox.

If a test fails, turn custom SMTP back off (Supabase default sender) while
fixing DNS, so auth email keeps working for testing.

---

## 3. Rate limits

Where: **Authentication > Rate Limits** in the Supabase dashboard
(sometimes under **Authentication > Configuration > Rate Limits**).
These server limits are the real protection. The login page also has a
client-side guard (60-second cooldown between email links, max 5 email
links per hour per browser, password sign-in paused after 5 failed
tries), but that is only UX; anyone can bypass it, so keep the server
limits on.

Recommended starting values, then adjust from real usage:

| Setting | Start with | Why |
|---|---|---|
| Emails sent per hour | `100` | Only meaningful after custom SMTP; the built-in sender's own cap is far lower. Raise as signups grow, stay inside the Resend plan quota. |
| Minimum interval between emails to the same user (OTP / magic link / recovery) | `60` seconds | Matches the login page cooldown, so the UI never promises a resend the server will refuse. |
| Sign-ups and sign-ins per 5 minutes per IP | keep the Supabase default (do not raise) | Slows password guessing without hurting real users. |
| Token refreshes per 5 minutes per IP | keep the Supabase default | Normal app use stays well under it. |

Also consider, later and carefully:

- **CAPTCHA (Authentication > Bot and Abuse Protection)**: do not enable
  it until the frontend sends a CAPTCHA token with every auth request.
  Turning it on first will break sign-in, sign-up, magic link, and
  password reset for everyone.
- **Leaked password protection** and a stronger minimum password length
  (Authentication > Providers > Email, or Policies, depending on
  dashboard version): worth enabling before paid launch. Raising the
  minimum length also means updating the "Minimum 6 characters" hint on
  the login page in the same change.

---

## 4. What the login page already does (for reference)

So dashboard settings and UI copy stay in sync:

- **Forgot password** and **magic link** always show the same generic
  message, whether or not the email has an account ("If this email has a
  Thawlo account, a password reset link is on its way... If you signed up
  with Google, use Continue with Google. If you have no account yet,
  create one."). This stops strangers probing which emails are
  registered. A server rate limit is the only error shown, because it
  reveals nothing about the account.
- **Wrong password** shows one generic guide (check password / Google /
  confirm link / forgot / create account). "Email not confirmed" is
  deliberately folded into the same message.
- **Sign-up with an existing email** shows the same generic "check your
  email... if this email already has an account, sign in instead" notice
  as a brand-new sign-up.
- Raw Supabase error text is never shown to users; `lib/auth-client.ts`
  maps every error to safe, simple words.
- A hidden honeypot field silently drops bot submissions before any API
  call.

## 5. Launch checklist for email

- [ ] Four templates pasted, subjects set, saved.
- [ ] Site URL + redirect URLs correct for the live domain.
- [ ] Domain owned, DNS added, Resend shows Verified (SPF + DKIM).
- [ ] DMARC record added.
- [ ] `hello@thawlo.com` receives replies in a monitored inbox.
- [ ] Custom SMTP saved in Supabase; sender name `Thawlo`.
- [ ] Confirm, reset, and magic-link tests pass in Gmail + Outlook,
      SPF/DKIM/DMARC all PASS, buttons and fallback links work.
- [ ] Rate limits set as in section 3.
