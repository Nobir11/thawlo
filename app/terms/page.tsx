export const metadata = { title: "Terms — Thawlo" };

export default function Terms() {
  return (
    <main className="legal">
      <p className="mono" style={{ color: "var(--ice)" }}>Thawlo</p>
      <h1>Terms, in simple words.</h1>
      <p>Last updated 29 December 2026. Built and run by Nobir Hossen.</p>

      <h2>What Thawlo does</h2>
      <p>Thawlo writes follow-up messages for a client who went silent. It never sends anything for you. You change the words, and you send it yourself, from your own account, one client at a time. Spam is not allowed.</p>

      <h2>Plans and limits</h2>
      <ul>
        <li>Free: 1 full check a day, no sign-up.</li>
        <li>7-day free trial: bring back 5 clients. No card.</li>
        <li>14-day sprint: $29 once. 5 clients a day, 15 clients in 14 days.</li>
        <li>Monthly: $19 a month. 5 clients a day, 50 clients a month. Cancel anytime.</li>
        <li>Founding: $49 once (normal price $97). 10 clients a day, 100 clients a month, for as long as Thawlo runs. Only 25 founding spots.</li>
        <li>Unused limits do not carry to the next day or month. Limits keep quality high and costs honest.</li>
      </ul>

      <h2>Money-back promise</h2>
      <p>Not happy? Email nobir.contact@gmail.com within 14 days of payment. You get all your money back. No forms. No questions.</p>

      <h2>Honest limits</h2>
      <p>Thawlo gives advice, not a promise. Some clients are truly lost, and Thawlo will say so. No reply and no income is guaranteed.</p>

      <h2>Your data</h2>
      <p>See the <a className="link-btn" href="/privacy">Privacy page</a>. Free checks are not saved. Your saved clients belong to you. Ask us and we delete them.</p>

      <p style={{ marginTop: 36 }}><a className="link-btn" href="/">← Back to Thawlo</a></p>
    </main>
  );
}
