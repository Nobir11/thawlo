import Demo from "@/components/Demo";
import MobileCTA from "@/components/MobileCTA";
import HeroAnimation from "@/components/HeroAnimation";
import { getSettings } from "@/lib/settings";

const foundingUrl =
  process.env.NEXT_PUBLIC_FOUNDING_URL || "mailto:nobir.contact@gmail.com?subject=Thawlo%20founding%20access";
const monthlyUrl =
  process.env.NEXT_PUBLIC_MONTHLY_URL || "mailto:nobir.contact@gmail.com?subject=Thawlo%20monthly";
export default async function Home() {
  const settings = await getSettings();
  const foundingRemaining = settings.foundingSpots || process.env.FOUNDING_REMAINING;
  return (
    <>
      {settings.maintenance && <div className="site-banner" role="status">{settings.maintenance}</div>}
      {settings.announcement && <div className="site-banner">{settings.announcement}</div>}
      <header className="nav">
        <div className="wrap nav-inner">
          <a className="logo" href="#top" aria-label="Thawlo home">
            <span className="logo-mark" aria-hidden="true" />
            Thawlo
          </a>
          <nav className="nav-links" aria-label="Sections">
            <a href="#demo">Sample</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="nav-cta">
            <a className="nav-login" href="/login">Sign in</a>
            <a className="btn btn-primary btn-pill" href="/login?tab=up&next=trial">Start free trial</a>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="hero">
          <div className="wrap hero-grid">
            <div>
              <span className="mono eyebrow">For freelancers · coaches · consultants</span>
              <h1>Client went silent?<br />Get a <span className="frozen">reply.</span></h1>
              <p className="hero-sub">
                Paste the chat. See why they stopped replying. Get 3 follow-up messages that bring the client back.
              </p>
              <div className="hero-ctas">
                <a className="btn btn-primary" href="#demo">Check my silent client, free →</a>
                <a className="btn btn-ghost" href="#sample">See an example</a>
              </div>
              <p className="microcopy">Free · No sign-up · 7-day trial, no card · Takes 40 seconds</p>
            </div>

            <HeroAnimation />
          </div>
        </section>

        {/* Proof strip — true lines only, no fake logos */}
        <div className="proof">
          <div className="wrap">
            <p>
              Built by <b>Nobir Hossen</b>, a freelancer who lost clients to silence. Money stuck in silent chats.
              No fake logos. Try the free check. That is the proof.
            </p>
          </div>
        </div>

        {/* Demo */}
        <section id="demo">
          <div className="wrap">
            <div className="section-head" style={{ marginInline: "auto", textAlign: "center" }}>
              <h2>Try it on your silent client.</h2>
              <p>Paste one silent chat. Get the reason, and 3 messages to send.</p>
            </div>
            <Demo />
          </div>
        </section>

        {/* Bento */}
        <section style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="section-head">
              <h2>What you get</h2>
            </div>
            <div className="bento">
              <div className="bento-card wide">
                <span className="mono c-ice">01 · Why silent</span>
                <h3>Why they stopped replying</h3>
                <p>Real reasons from your chat. Not general advice.</p>
              </div>
              <div className="bento-card">
                <span className="mono c-thaw">02 · Reply chance</span>
                <h3>0 to 100, honestly</h3>
                <p>Know who is worth your time. And who to let go.</p>
              </div>
              <div className="bento-card">
                <span className="mono c-amber">03 · 3 messages</span>
                <h3>Ready to send</h3>
                <p>Send today, day 3, day 8. Short. Human. In your words.</p>
              </div>
              <div className="bento-card">
                <span className="mono c-revive">04 · Helpful note</span>
                <h3>A reason to reply</h3>
                <p>One helpful page they can share with a partner.</p>
              </div>
              <div className="bento-card">
                <span className="mono c-obj">05 · If they push back</span>
                <h3>Answers ready</h3>
                <p>Too much money. Bad time. Ask my partner. Answers ready before they ask.</p>
              </div>
            </div>
            <div className="center-cta">
              <a className="btn btn-primary" href="#demo">Check my silent client, free</a>
            </div>
          </div>
        </section>

        {/* Before / after (sample, labelled as sample) */}
        <section id="sample" style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="section-head">
              <h2>No reply is not a no.</h2>
              <p>One example. A silent client who replied again.</p>
            </div>
            <div className="ba-grid">
              <div className="ba-card">
                <span className="mono c-ice">Before · no reply</span>
                <div className="thread">
                  <div className="bubble them">How much do you charge?</div>
                  <div className="bubble you">90-day system is $1,500. Want the breakdown?</div>
                  <div className="bubble them">Sounds good. Let me check with my partner.</div>
                  <span className="mono seen">Seen · 21 days ago</span>
                </div>
              </div>
              <div className="ba-card after">
                <span className="mono c-revive">After · reply came</span>
                <div className="thread">
                  <div className="bubble you">Quick one. I found where clients stop replying. Want it in 3 short lines?</div>
                  <div className="bubble them">Yes please. And send that summary again?</div>
                  <div className="bubble you">Done. 15 minutes Thursday to walk through it?</div>
                </div>
              </div>
            </div>
            <p style={{ marginTop: 20 }}>
              <a className="link-btn" href="#demo">Try it yourself, free →</a>
            </p>
          </div>
        </section>

        {/* How it works */}
        <section style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="section-head"><h2>Paste. See why. Send. That is all.</h2></div>
            <div className="steps">
              <div className="step">
                <span className="mono">Step 1</span>
                <h3>Paste</h3>
                <p>One silent chat. No sign-up. No long form.</p>
              </div>
              <div className="step">
                <span className="mono">Step 2</span>
                <h3>See why</h3>
                <p>Reply chance, the reason, 3 messages. In seconds.</p>
              </div>
              <div className="step">
                <span className="mono">Step 3</span>
                <h3>Send it yourself</h3>
                <p>You send it yourself, from your own account, in your own words.</p>
              </div>
            </div>
            <div className="center-cta">
              <a className="btn btn-primary" href="#demo">Check my silent client, free</a>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="section-head">
              <h2>Bring back one silent client. That one client pays for Thawlo.</h2>
            </div>
            <div className="pricing">
              <div className="price-card">
                <span className="mono c-ice">Free + 7-day trial</span>
                <p className="price">$0</p>
                <p className="price-for">See it work on your own ghost first.</p>
                <ul>
                  <li>1 full check free today, no sign-up</li>
                  <li>7-day trial: bring back 5 clients</li>
                  <li>Reply chance, why silent, 3 messages</li>
                  <li>Helpful note + answers if they push back</li>
                  <li>Saved list, see who replied</li>
                  <li>No card upfront</li>
                </ul>
                <a className="btn btn-ghost" href="/login?tab=up&next=trial">Start free trial</a>
              </div>
              <div className="price-card">
                <span className="mono c-amber">14-day sprint</span>
                <p className="price">$29 <small>once</small></p>
                <p className="price-for">Many silent clients? Clear them fast.</p>
                <ul>
                  <li>Bring back 15 clients in 14 days</li>
                  <li>Up to 5 clients a day</li>
                  <li>Everything: helpful note, answers, your voice</li>
                  <li>Saved list, who replied, what to do next</li>
                  <li>$29 credited toward founding</li>
                  <li>14-day money-back guarantee</li>
                </ul>
                <a className="btn btn-ghost" href={monthlyUrl}>Start 14-day sprint</a>
              </div>
              <div className="price-card featured">
                <span className="mono">
                  Founding lifetime{foundingRemaining ? ` · ${foundingRemaining} of 25 left` : " · 25 spots total"}
                </span>
                <p className="price"><span className="anchor">$97</span>$49 <small>once</small> <span className="save">Save 49%</span></p>
                <p className="price-for">Pay once. Bring clients back for as long as Thawlo runs.</p>
                <ul>
                  <li>10 clients a day, 100 a month, for life</li>
                  <li>Why silent, reply chance, 3 messages</li>
                  <li>Helpful one-page note builder</li>
                  <li>Answers for "too much" and "later"</li>
                  <li>Bring back old clients too</li>
                  <li>Messages in your own voice</li>
                  <li>Saved list, who replied, what to do next</li>
                  <li>Founding updates, price locked forever</li>
                </ul>
                <a className="btn btn-primary" href={foundingUrl}>Get founding · $49 once</a>
              </div>
              <div className="price-card">
                <span className="mono c-revive">Monthly</span>
                <p className="price">$19 <small>/month</small></p>
                <p className="price-for">New silent clients every month? This is for you.</p>
                <ul>
                  <li>5 clients a day, 50 a month</li>
                  <li>Everything: helpful note, answers, your voice</li>
                  <li>Saved list, who replied, what to do next</li>
                  <li>Limit starts fresh every day and month</li>
                  <li>Cancel anytime</li>
                  <li>14-day money-back guarantee</li>
                </ul>
                <a className="btn btn-ghost" href={monthlyUrl}>Start monthly</a>
              </div>
            </div>
            <p className="guarantee">
              14-day money-back guarantee, unconditional. Email within 14 days, full refund, no forms, no questions. Founding is capped at 25 spots so quality stays honest. Regular price $97 after the founding cohort.
            </p>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="section-head" style={{ marginInline: "auto", textAlign: "center" }}>
              <h2>Before you paste</h2>
            </div>
            <div className="faq">
              <details>
                <summary>Is my thread private?</summary>
                <p>Your chat is used only to make your answer. We do not sell it. You can remove names before you paste. It still works. One honest note: some free AI services may keep what you send, under their own rules. For real client chats, paid AI is safer. We will move to paid AI as customers grow.</p>
              </details>
              <details>
                <summary>Will it sound like me?</summary>
                <p>The messages are short and made from your chat. Change them into your own words before you send. Thawlo never sends anything for you. Every message goes from your account, your way.</p>
              </details>
              <details>
                <summary>What does founding lifetime mean?</summary>
                <p>Pay $49 once (normal price $97). Bring back up to 10 clients a day and 100 a month for as long as Thawlo runs, at no further cost. Only 25 founding spots exist at this price. Sign in with Google, email and password, or a magic link.</p>
              </details>
              <details>
                <summary>What if no client replies?</summary>
                <p>Email us within 14 days. You get your money back. No forms. No questions. And if Thawlo honestly says a client is lost, that also saves your time.</p>
              </details>
              <details>
                <summary>Who is this for?</summary>
                <p>Freelancers, coaches and consultants. Your client liked you, heard the price, then went silent. That is who Thawlo helps. It does not help with cold messages to strangers.</p>
              </details>
            </div>
            <div className="center-cta">
              <a className="btn btn-primary" href="#demo">Check my silent client, free</a>
            </div>
          </div>
        </section>

        {/* Closer */}
        <section className="closer">
          <div className="wrap">
            <h2>Get one reply today.</h2>
            <p className="microcopy" style={{ fontSize: 16 }}>The silent client in your head right now. That one.</p>
            <a className="btn btn-primary" href="#demo">Check my silent client, free</a>
            <p className="microcopy">Free · No sign-up · 7-day trial, no card · Takes 40 seconds</p>
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap footer-inner">
          <span>Thawlo · Built by Nobir Hossen</span>
          <span>
            <a href="mailto:nobir.contact@gmail.com">nobir.contact@gmail.com</a>
            {" · "}
            <a href="#pricing">Pricing</a>
            {" · "}
            <a href="#faq">FAQ</a>
            {" · "}
            <a href="/privacy">Privacy</a>
            {" · "}
            <a href="/terms">Terms</a>
          </span>
        </div>
      </footer>

      <MobileCTA />
    </>
  );
}
