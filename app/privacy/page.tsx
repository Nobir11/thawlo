export const metadata = { title: "Privacy — Thawlo" };

export default function Privacy() {
  return (
    <main className="legal">
      <p className="mono" style={{ color: "var(--ice)" }}>Thawlo</p>
      <h1>Privacy, plainly.</h1>
      <p>Last updated 29 December 2026. Built and run by Nobir Hossen.</p>

      <h2>Your threads</h2>
      <ul>
        <li>The free diagnosis is not stored. Your pasted thread is processed to produce the result, then discarded. An identical-input cache may keep the diagnosis output (not your identity) for up to 24 hours.</li>
        <li>We never sell your data and never train models on your threads.</li>
        <li>Remove names before pasting if you prefer. The diagnosis still works.</li>
        <li>Honest caveat: some free AI providers may use submitted content under their own terms. Paid routes with no-training terms are preferred for real client threads, and we say so on the demo itself.</li>
      </ul>

      <h2>Accounts (after payment only)</h2>
      <ul>
        <li>No account is needed for the free diagnosis or for checkout. Checkout asks name, email, payment. Nothing else.</li>
        <li>After payment you sign in with Google or a magic link to your checkout email. No password is created or stored by us.</li>
        <li>Saved revivals store the diagnosis. Raw thread text is saved only if you explicitly opt in.</li>
        <li>Account data lives in Supabase (Postgres) with row-level security: your rows are readable only by you. Data is encrypted in transit (TLS) and at rest by the provider.</li>
      </ul>

      <h2>Payments</h2>
      <p>Payments run through Gumroad or Whop as merchant of record. Card details never touch Thawlo servers. We receive your email, plan, and sale ID to grant access.</p>

      <h2>Deletion</h2>
      <p>Email nobir.contact@gmail.com from your account email and your account, entitlements, and saved revivals are deleted. Refunds follow the 14-day guarantee in the Terms.</p>

      <p style={{ marginTop: 36 }}><a className="link-btn" href="/">← Back to Thawlo</a></p>
    </main>
  );
}
