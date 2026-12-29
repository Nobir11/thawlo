export const metadata = { title: "Terms — Thawlo" };

export default function Terms() {
  return (
    <main className="legal">
      <p className="mono" style={{ color: "var(--ice)" }}>Thawlo</p>
      <h1>Terms, plainly.</h1>
      <p>Last updated 29 December 2026. Built and run by Nobir Hossen.</p>

      <h2>What Thawlo is</h2>
      <p>Thawlo drafts revival messages for warm leads who went silent. It never sends anything for you. You edit every draft and send it yourself, from your own account, one lead at a time. Automated outreach and spam are against these terms.</p>

      <h2>Plans</h2>
      <ul>
        <li>Free diagnosis: no sign-up, rate-limited.</li>
        <li>Founding lifetime: $49 once (regular $97), 25 diagnoses per month for as long as Thawlo operates, capped at 25 founding spots.</li>
        <li>Monthly: $19 per month, 25 diagnoses per month, cancel anytime.</li>
        <li>Unused runs do not roll over. The cap exists so quality and costs stay honest.</li>
      </ul>

      <h2>Guarantee</h2>
      <p>14-day money-back guarantee, unconditional. Email nobir.contact@gmail.com within 14 days of purchase for a full refund. No forms, no exit interview.</p>

      <h2>Honest limits</h2>
      <p>A diagnosis is advice, not a promise. Some leads are genuinely dead, and Thawlo will say so. No result, reply, or revenue is guaranteed.</p>

      <h2>Your data</h2>
      <p>See the <a className="link-btn" href="/privacy">Privacy page</a>. Free diagnoses are not stored. Saved revivals belong to you and can be deleted on request.</p>

      <p style={{ marginTop: 36 }}><a className="link-btn" href="/">← Back to Thawlo</a></p>
    </main>
  );
}
