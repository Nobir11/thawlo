export const metadata = { title: "Privacy — Thawlo" };

export default function Privacy() {
  return (
    <main className="legal">
      <p className="mono" style={{ color: "var(--ice)" }}>Thawlo</p>
      <h1>Privacy, in simple words.</h1>
      <p>Last updated 29 December 2026. Built and run by Nobir Hossen.</p>

      <h2>Your chats</h2>
      <ul>
        <li>The free check is not saved. You paste a chat, Thawlo makes your answer, then the chat is thrown away. The answer may stay in a short cache for up to 24 hours, without your name.</li>
        <li>We never sell your data. We never train AI on your chats.</li>
        <li>You can remove names before you paste. It still works.</li>
        <li>One honest note: some free AI services may keep what you send, under their own rules. For real client chats, paid AI is safer. We will move to paid AI as customers grow.</li>
      </ul>

      <h2>Your account</h2>
      <ul>
        <li>The first free check needs no account.</li>
        <li>Sign in with Google, email and password, or an email link.</li>
        <li>When you are signed in, Thawlo saves your answer so you can see it later. It does not save the raw chat.</li>
        <li>Your data lives in Supabase. Only you can read your own rows. Data is locked in transit and at rest.</li>
      </ul>

      <h2>Payment</h2>
      <p>Payment runs through Gumroad or Whop. Your card never touches Thawlo. We only get your email, your plan, and a sale number, so we can open your access.</p>

      <h2>Delete everything</h2>
      <p>Email nobir.contact@gmail.com from your account email. We delete your account, your plan, and your saved clients. Money back follows the 14-day promise in the Terms.</p>

      <p style={{ marginTop: 36 }}><a className="link-btn" href="/">← Back to Thawlo</a></p>
    </main>
  );
}
