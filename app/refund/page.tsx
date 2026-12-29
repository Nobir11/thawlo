export const metadata = { title: "Refund promise — Thawlo" };
export default function Refund() {
  return (
    <main className="legal">
      <p className="mono" style={{ color: "var(--ice)" }}>Thawlo</p>
      <h1>7 days. Real reason. Money back.</h1>
      <p>Last updated 30 December 2026.</p>
      <h2>How it works</h2>
      <ul>
        <li>Pay, then try Thawlo on your real silent clients.</li>
        <li>Not for you? Within 7 days, open your dashboard, Billing, pick a reason, tell us what happened. Or email nobir.contact@gmail.com from your account email.</li>
        <li>We reply within 2 business days. Approved refunds go back to your card through Gumroad, in full.</li>
      </ul>
      <h2>When it does not apply</h2>
      <ul>
        <li>After day 7 from payment.</li>
        <li>No real reason given.</li>
        <li>You used more than 10 credits, or a client already replied or paid you. That means it worked.</li>
        <li>Abuse: spam, credit farming, account sharing, chargeback fraud.</li>
      </ul>
      <p>Before you pay, you already get a free check and a 7-day free trial with no card. So the risk is small, and the promise is real. Full detail in the <a className="link-btn" href="/terms">Terms</a>.</p>
      <p style={{ marginTop: 36 }}><a className="link-btn" href="/">← Back to Thawlo</a></p>
    </main>
  );
}
