import dynamic from "next/dynamic";
import MobileCTA from "@/components/MobileCTA";
import PromoBox from "@/components/PromoBox";
import Logo from "@/components/Logo";
import { getSettings, settingOn, popupDelaySeconds } from "@/lib/settings";

// Demo sits below the fold: lazy-load its JS so the hero paints first.
const Demo = dynamic(() => import("@/components/Demo"), {
  loading: () => (
    <div className="panel demo-panel demo-loading" role="status" aria-label="Loading the silent-client check">
      <span className="mono">Loading your check…</span>
      <div className="demo-loading-bar" aria-hidden="true"><span /></div>
    </div>
  ),
});

// Homepage is mostly static; refresh settings/pricing copy once a minute.
export const revalidate = 60;

const foundingUrl = process.env.NEXT_PUBLIC_FOUNDING_URL || "/login";
const monthlyUrl = process.env.NEXT_PUBLIC_MONTHLY_URL || "/login";
export default async function Home() {
  const settings = await getSettings();
  const foundingRemaining = settings.foundingSpots || process.env.FOUNDING_REMAINING;
  const trialOn = settingOn(settings.trialOn);
  const freeCheckOn = settingOn(settings.freeCheckOn);
  const checkCta = freeCheckOn ? "Check my silent client, free" : "Check my silent client";
  const microLine = freeCheckOn
    ? trialOn
      ? "Free · No sign-up · 7-day trial, no card · Takes 40 seconds"
      : "Free · No sign-up · Takes 40 seconds"
    : trialOn
      ? "7-day trial, no card · Takes 40 seconds"
      : "Takes 40 seconds · You send every message yourself";
  return (
    <>
      {settings.maintenance && <div className="site-banner" role="status">{settings.maintenance}</div>}
      {settings.announcement && <div className="site-banner">{settings.announcement}</div>}
      <header className="nav nav-home">
        <div className="wrap nav-inner">
          <a className="logo" href="#top" aria-label="Thawlo home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
<span className="logo-word wordmark">Thawlo</span>
          </a>
          <nav className="nav-links" aria-label="Sections">
            <a href="#sample">Example</a>
            <a href="#how">How it works</a>
            <a href="#demo">Features</a>
            <a href="#pricing">Pricing</a>
            <a href="#compare">Compare</a>
          </nav>
          <div className="nav-cta">
            <a className="nav-login" href="/login">Sign in</a>
            {trialOn ? (
              <a className="btn btn-primary btn-pill" href="/login?tab=up&next=trial">Start free trial</a>
            ) : (
              <a className="btn btn-primary btn-pill" href={foundingUrl}>Get founding · $49</a>
            )}
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="hero hero-clean">
          <div className="wrap hero-center">
            <span className="mono eyebrow">For freelancers, coaches, consultants, agencies and professionals who win clients by chat</span>
            {settings.heroHeadline ? <h1>{settings.heroHeadline}</h1> : <h1>Client went silent?<br />Get a <span className="frozen">reply.</span></h1>}
            <p className="hero-sub">{settings.heroSub || "Paste the chat. See why they stopped replying. Get 3 follow-up messages that bring the client back."}</p>
            <a className="hero-prompt" href="#demo" aria-label="Start the silent client check">
              <span className="hero-prompt-dot" aria-hidden="true">✦</span>
              <span>Paste a silent client chat…</span>
              <span className="hero-prompt-go">{settings.heroCta || checkCta} →</span>
            </a>
            <div className="hero-pills" aria-label="What Thawlo gives you">
              <a href="#demo">Why silent</a><a href="#demo">Reply chance</a><a href="#demo">3 messages</a><a href="#pricing">Client system</a>
            </div>
            <p className="microcopy">{microLine}</p>
            <div className="hero-flow" aria-hidden="true"><span>Seen · 21 days</span><i>→</i><span className="flow-mid">Thawlo check</span><i>→</i><span className="flow-win">Reply came ✓</span></div>
          </div>
        </section>

        {/* Proof strip — true lines only, no fake logos */}
        <div className="proof">
          <div className="wrap">
            <p>
              Built for one painful moment: <b>a good client who stopped replying.</b> No fake logos,
              no invented results. {freeCheckOn ? "Run the free check on your own chat." : "Run a check on your own chat."} That is the proof.
            </p>
          </div>
        </div>

        {/* Demo */}
        <section id="demo">
          <div className="wrap">
            <div className="section-head" style={{ marginInline: "auto", textAlign: "center" }}>
              <span className="mono eyebrow demo-eyebrow">The 40-second check</span>
              <h2>That silent client? Bring them back.</h2>
              <p>Paste the last chat. See why they went quiet, how likely a reply is, and exactly what to send next.</p>
            </div>
            <Demo
              trialOn={trialOn}
              freeCheckOn={freeCheckOn}
              popupOn={settingOn(settings.popupOn)}
              popupTitle={settings.popupTitle}
              popupText={settings.popupText}
              popupCta={settings.popupCta}
              popupDelaySec={popupDelaySeconds(settings.popupDelaySec)}
            />
          </div>
        </section>

        {/* Bento */}
        <section id="how" style={{ paddingTop: 0 }}>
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
              <div className="bento-card crm-card">
                <div>
                  <span className="mono c-ice">06 · Client list + reminders</span>
                  <h3>Every silent client, in one calm list</h3>
                  <p>Your built-in client system: who went quiet, who replied, what to send next, and a gentle nudge on day 3 and day 8 so no warm lead slips away again.</p>
                </div>
                <ul className="crm-pills" aria-label="Client system includes">
                  <li>Client list</li>
                  <li>Follow-up reminders</li>
                  <li>Reply tracking</li>
                  <li>Your voice profile</li>
                </ul>
              </div>
            </div>
            <div className="center-cta">
              <a className="btn btn-primary" href="#demo">{checkCta}</a>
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
              <a className="link-btn" href="#demo">{freeCheckOn ? "Try it yourself, free →" : "Try it yourself →"}</a>
            </p>
          </div>
        </section>

        {/* How it works */}
        <section id="compare" style={{ paddingTop: 0 }}>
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
              <a className="btn btn-primary" href="#demo">{checkCta}</a>
            </div>
          </div>
        </section>


        {/* Honest comparison */}
        <section style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="section-head">
              <h2>Thawlo, doing nothing, or ChatGPT?</h2>
              <p>Honest answer: all three can work. Here is what each one actually gives you.</p>
            </div>
            <div className="compare-wrap">
              <table className="compare">
                <thead>
                  <tr><th scope="col">What you need</th><th scope="col">Thawlo</th><th scope="col">Doing nothing</th><th scope="col">ChatGPT</th></tr>
                </thead>
                <tbody>
                  <tr><th scope="row">Why they went silent</th><td>Read from your chat, with the signs shown</td><td>You guess</td><td>Can guess, if you prompt it well</td></tr>
                  <tr><th scope="row">Reply chance, 0-100</th><td>Yes, honest, even when it is low</td><td>No</td><td>No steady score</td></tr>
                  <tr><th scope="row">3 timed messages</th><td>Today, day 3, day 8, ready to copy</td><td>No</td><td>One draft at a time, you plan the timing</td></tr>
                  <tr><th scope="row">Helpful note + pushback answers</th><td>Built in</td><td>No</td><td>Only if you ask, one by one</td></tr>
                  <tr><th scope="row">Saved list, who replied</th><td>Yes, with what to do next</td><td>Your memory</td><td>No</td></tr>
                  <tr><th scope="row">Cost</th><td>{freeCheckOn ? "First check free, " : ""}founding $49 once</td><td>Free, but the client stays silent</td><td>Free tier or your own plan</td></tr>
                  <tr><th scope="row">Who sends it</th><td>You, always</td><td>Nobody</td><td>You</td></tr>
                </tbody>
              </table>
            </div>
            <p className="microcopy">ChatGPT is a good general tool. Thawlo is built for one job: a client who went silent. If one reply pays for it, the maths is simple.</p>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="section-head">
              <h2>Bring back one silent client. That one client pays for Thawlo.</h2>
              {settings.priceText && <p className="price-text">{settings.priceText}</p>}
            </div>
            <div className="trial-strip">
              <div>
                <span className="mono c-ice">{trialOn ? "Free first" : "Start here"}</span>
                <p><strong>$0 to start.</strong> {freeCheckOn ? "1 full check free today, no sign-up. " : ""}{trialOn ? "7-day trial, bring back 5 clients, no card upfront." : ""}</p>
              </div>
              {trialOn && <a className="btn btn-ghost" href="/login?tab=up&next=trial">Start free trial</a>}
            </div>
            <div className="pricing pricing-two">
              <div className="price-card">
                <span className="mono c-revive">Monthly</span>
                <p className="price">$9.99 <small>/month</small></p>
                <p className="price-for">Start small. Cancel anytime. Your client list, reminders and voice profile included.</p>
                <ul>
                  <li>5 clients a day, 50 a month</li>
                  <li>Why silent, reply chance, 3 messages</li>
                  <li>Helpful note + answers for "too much" and "later"</li>
                  <li>Client list with follow-up reminders, so no one slips away</li>
                  <li>Your profile + voice, saved once, used in every message</li>
                  <li>Who replied, who is still silent, what to do next</li>
                  <li>7-day money-back promise</li>
                </ul>
                <p className="price-note">5 months of monthly = $49.95. That is already more than founding.</p>
                <a className="btn btn-ghost" href={monthlyUrl}>Start monthly · $9.99</a>
              </div>
              <div className="price-card featured">
                <span className="mono">
                  Founding lifetime{foundingRemaining ? ` · ${foundingRemaining} of 25 left` : " · 25 spots total"}
                </span>
                <p className="price"><span className="anchor">$97</span>$49 <small>once</small> <span className="save">Save 49%</span></p>
                <p className="price-for">Pay once. Never pay again. The full client system, yours for life. The smart choice if you will use Thawlo for 5 months or more.</p>
                <ul>
                  <li>10 clients a day, 100 a month, for life</li>
                  <li>Why silent, reply chance, 3 messages</li>
                  <li>Helpful one-page note builder</li>
                  <li>Answers for "too much" and "later"</li>
                  <li>Full client system for life: unlimited clients in your list</li>
                  <li>Unlimited follow-up reminders + activity history</li>
                  <li>Your profile + voice, saved once, used in every message</li>
                  <li>Priority access to new tools as they launch</li>
                  <li>Bring back old clients too</li>
                  <li>Founding updates, price locked forever</li>
                </ul>
                <p className="price-note">Less than 5 months of monthly. Then it is free, for life.</p>
                <a className="btn btn-primary" href={foundingUrl}>Get founding · $49 once</a>
              </div>
            </div>
            <PromoBox foundingUrl={foundingUrl} monthlyUrl={monthlyUrl} />
            <div className="guarantee-card">
              <span className="mono c-revive">7-day money-back promise</span>
              <h3>Not happy? You get your money back.</h3>
              <p>Full refund. Tell us the real reason, no hard feelings. Founding is capped at 25 spots so quality stays honest. Regular price $97 after the founding cohort.</p>
              <span className="guarantee-mail">Email us within 7 days</span>
            </div>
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
                <p>Email us within 7 days. You get your money back. Tell us the real reason and we make it right. And if Thawlo honestly says a client is lost, that also saves your time.</p>
              </details>
              <details>
                <summary>Is it too expensive?</summary>
                <p>Monthly is $9.99. Founding is $49 once, less than 5 months of monthly, then free for life. One silent client who replies and pays is usually worth far more than that. And you do not have to guess: {freeCheckOn ? "run the free check first, " : ""}{trialOn ? "use the 7-day trial with no card, " : ""}and every paid plan has a 7-day money-back promise.</p>
              </details>
              <details>
                <summary>Will it spam my clients?</summary>
                <p>No. Thawlo never sends anything. It writes 3 short messages, spaced today, day 3 and day 8, and you send each one yourself, or not at all. If the reply chance is low, Thawlo will honestly tell you to let go instead of chasing.</p>
              </details>
              <details>
                <summary>How fast do I get an answer?</summary>
                <p>About 40 seconds. Paste the chat, get the reason, the reply chance and your 3 messages. Sending message 1 today, in a weekday morning, is the fastest honest move.</p>
              </details>
              <details>
                <summary>Who is this for?</summary>
                <p>Freelancers, coaches, consultants, agencies and professionals. Your client liked you, heard the price, then went silent. That is who Thawlo helps. It does not help with cold messages to strangers.</p>
              </details>
            </div>
            <div className="center-cta">
              <a className="btn btn-primary" href="#demo">{checkCta}</a>
            </div>
          </div>
        </section>

        {/* Closer */}
        <section className="closer">
          <div className="wrap">
            <h2>Get one reply today.</h2>
            <p className="microcopy" style={{ fontSize: 16 }}>The silent client in your head right now. That one.</p>
            <a className="btn btn-primary" href="#demo">{checkCta}</a>
            <p className="microcopy">{microLine}</p>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="wrap">
          <div className="footer-grid">
            <div className="footer-brand">
              <a className="logo" href="#top" aria-label="Thawlo home">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <Logo size={34} />
                <span className="logo-word">Thawlo</span>
              </a>
              <p>Client went silent? Paste the chat, see why, and send the message that brings them back. You send every message yourself.</p>
              <span className="footer-chip">7-day money-back promise</span>
            </div>
            <nav className="footer-col" aria-label="Product">
              <h3>Product</h3>
              <a href="#demo">{freeCheckOn ? "Free silent-client check" : "Silent-client check"}</a>
              <a href="#sample">See an example</a>
              <a href="#pricing">Pricing</a>
              <a href="#faq">FAQ</a>
            </nav>
            <nav className="footer-col" aria-label="Account">
              <h3>Account</h3>
              <a href="/login">Sign in</a>
              {trialOn ? (
                <a href="/login?tab=up&next=trial">Start free trial</a>
              ) : (
                <a href={foundingUrl}>Get founding · $49</a>
              )}
              <a href="/privacy">Privacy</a>
              <a href="/terms">Terms</a>
            </nav>
            <div className="footer-col footer-promise">
              <h3>The promise</h3>
              <p>No fake logos. No invented results. An honest reply chance, even when it is low, and 3 short messages in your own voice.</p>
              <a className="link-btn" href="#demo">{checkCta} →</a>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Thawlo · Bring your silent client back.</span>
            <span className="footer-bottom-links">
              <a href="/privacy">Privacy</a>
              <a href="/terms">Terms</a>
              <a href="#top">Back to top ↑</a>
            </span>
          </div>
        </div>
      </footer>

      <MobileCTA freeCheckOn={freeCheckOn} />
    </>
  );
}
