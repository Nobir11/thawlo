import dynamic from "next/dynamic";
import MobileCTA from "@/components/MobileCTA";
import PricingPromo from "@/components/PricingPromo";
import VisitOffer from "@/components/VisitOffer";
import Logo from "@/components/Logo";
import { getSettings, settingOn, popupDelaySeconds, offerDelaySeconds } from "@/lib/settings";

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
            <a className="nav-active" href="#sample">Example</a>
            <a href="#how">How it works</a>
            <a href="#demo">Features</a>
            <a href="#pricing">Pricing</a>
            <a href="#compare">Compare</a>
          </nav>
          <div className="nav-cta">
            {freeCheckOn && <span className="nav-status"><i aria-hidden="true" />Free check open</span>}
            <a className="nav-login" href="/login"><span className="login-full">Sign in</span><span className="login-short">Log in</span></a>
            {trialOn ? (
              <a className="btn btn-primary btn-pill" href="/login?tab=up&next=trial"><span className="trial-full">Start free trial</span><span className="trial-short">Trial</span></a>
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
            <span className="mono eyebrow">For people who win clients by chat</span>
            {settings.heroHeadline ? <h1>{settings.heroHeadline}</h1> : <h1>Client went silent?<br />Get a <span className="frozen">reply.</span></h1>}
            <p className="hero-sub">{settings.heroSub || "Paste the chat. See why they stopped replying. Get 3 follow-up messages that bring the client back."}</p>
            <div id="demo" className="hero-check">
            <Demo trialOn={trialOn} freeCheckOn={freeCheckOn} popupOn={settingOn(settings.popupOn)} popupTitle={settings.popupTitle} popupText={settings.popupText} popupCta={settings.popupCta} popupDelaySec={popupDelaySeconds(settings.popupDelaySec)} />
            </div>
            <p className="microcopy">{microLine}</p>
            <div className="hero-flow" aria-hidden="true"><span>Seen · 21 days</span><i>→</i><span className="flow-mid">Thawlo check</span><i>→</i><span className="flow-win">Reply came ✓</span></div>
            <div className="hero-visual" aria-hidden="true">
              <div className="hv-card"><small>Reply chance</small><b>72%</b><span className="hv-bar"><i style={{width:"72%"}} /></span></div>
              <div className="hv-card hv-chat"><span className="hv-bubble them">Let me check…</span><span className="hv-bubble you">Want it in 3 lines?</span><span className="hv-bubble them win">Yes please ✓</span></div>
              <div className="hv-card"><small>Next message</small><b>Day 3</b><span className="hv-dots"><i className="on" /><i className="on" /><i /></span></div>
            </div>
          </div>
        </section>

        {/* Proof strip — true lines only, no fake logos */}
        <div className="proof">
          <div className="wrap">
            <p>
              Built for one moment: <b>a good client who stopped replying.</b> No fake logos. Your own chat is the proof.
            </p>
          </div>
        </div>

        <section className="motion-cards" aria-label="What Thawlo gives you"><div className="wrap"><div className="motion-grid">
          {[["◎","Why silent","The real reason, from your chat."],["◐","Reply chance","0-100. Who is worth your time."],["✉","3 messages","Day 1 · 3 · 8, in your voice."],["↩","Pushback replies","“Too much”, “later”, “busy”."],["◎","Client system","Silent → replied → won."],["◇","1 credit = 1 check","Trial 5 · Monthly 50 · Founding 100."]].map(([i,t,d],idx)=>(
            <article key={t} className="motion-card" style={{animationDelay:`${idx*0.12}s`}}><span>{i}</span><b>{t}</b><small>{d}</small></article>))}
        </div></div></section>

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
                <p>Real reasons from your chat.</p><div className="bv bv-chat" aria-hidden="true"><i>Seen · 21 days</i><b>Price? Timing? Partner?</b></div>
              </div>
              <div className="bento-card">
                <span className="mono c-thaw">02 · Reply chance</span>
                <h3>0 to 100, honestly</h3>
                <p>Worth your time, or let go.</p><div className="bv bv-score" aria-hidden="true"><b>72</b><span><i style={{width:"72%"}} /></span></div>
              </div>
              <div className="bento-card">
                <span className="mono c-amber">03 · 3 messages</span>
                <h3>Ready to send</h3>
                <p>Short. Human. Your words.</p><div className="bv bv-days" aria-hidden="true"><i>Today</i><i>Day 3</i><i>Day 8</i></div>
              </div>
              <div className="bento-card">
                <span className="mono c-revive">04 · Helpful note</span>
                <h3>A reason to reply</h3>
                <p>One page to share.</p><div className="bv bv-note" aria-hidden="true"><i /><i /><i className="short" /></div>
              </div>
              <div className="bento-card">
                <span className="mono c-obj">05 · If they push back</span>
                <h3>Answers ready</h3>
                <p>Ready when they reply.</p><div className="bv bv-days" aria-hidden="true"><i>Too much</i><i>Later</i><i>Busy</i></div>
              </div>
              <div className="bento-card crm-card">
                <div>
                  <span className="mono c-ice">06 · Client list + reminders</span>
                  <h3>Every silent client, in one calm list</h3>
                  <p>Who went quiet, who replied, what to send next. Nudges on day 3 and 8.</p>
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
            <p className="center-link" style={{ marginTop: 20 }}>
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
                <p>From your account, in your words.</p>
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
              <p>What each one actually gives you.</p>
            </div>
            <div className="compare-wrap">
              <table className="compare">
                <thead>
                  <tr><th scope="col">What you need</th><th scope="col">Thawlo</th><th scope="col">Doing nothing</th><th scope="col">ChatGPT</th></tr>
                </thead>
                <tbody>
                  <tr><th scope="row">Why they went silent</th><td>From your chat, signs shown</td><td>You guess</td><td>Guess, if prompted well</td></tr>
                  <tr><th scope="row">Reply chance, 0-100</th><td>Yes, honest, even when it is low</td><td>No</td><td>No steady score</td></tr>
                  <tr><th scope="row">3 timed messages</th><td>Today · Day 3 · Day 8</td><td>No</td><td>One draft, you plan timing</td></tr>
                  <tr><th scope="row">Helpful note + pushback answers</th><td>Built in</td><td>No</td><td>Only if you ask</td></tr>
                  <tr><th scope="row">Saved list, who replied</th><td>Yes + next step</td><td>Your memory</td><td>No</td></tr>
                  <tr><th scope="row">Cost</th><td>{freeCheckOn ? "First check free, " : ""}founding $49 once</td><td>Free, client stays silent</td><td>Free tier or your own plan</td></tr>
                  <tr><th scope="row">Who sends it</th><td>You, always</td><td>Nobody</td><td>You</td></tr>
                </tbody>
              </table>
            </div>
            <p className="microcopy center-micro">ChatGPT is general. Thawlo does one job: the silent client.</p>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="section-head">
              <h2>One client back pays for Thawlo.</h2>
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
                <p className="price-for">Start small. Cancel anytime.</p>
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
                <PricingPromo plan="monthly" checkoutUrl={monthlyUrl} label="Start monthly · $9.99" />
              </div>
              <div className="price-card featured">
                <span className="mono">
                  Founding lifetime{foundingRemaining ? ` · ${foundingRemaining} of 25 left` : " · 25 spots total"}
                </span>
                <p className="price"><span className="anchor">$97</span>$49 <small>once</small> <span className="save">Save 49%</span></p>
                <p className="price-for">Pay once. Never again. Full system for life.</p>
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
                <PricingPromo plan="founding" checkoutUrl={foundingUrl} label="Get founding · $49 once" primary />
              </div>
            </div>
            <div className="guarantee-card">
              <span className="mono c-revive">7-day money-back promise</span>
              <h3>Not happy? You get your money back.</h3>
              <p>Tell us the real reason within 7 days. Full refund.</p>
              <a className="guarantee-mail" href="mailto:nobir.contact@gmail.com?subject=Thawlo%207-day%20money-back">Email nobir.contact@gmail.com within 7 days</a><p className="guarantee-terms">Full details in <a href="/terms">Terms</a> · <a href="/refund">Refund policy</a></p>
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
                <p>Used only for your answer. Never sold. Remove names first if you like.</p>
              </details>
              <details>
                <summary>Will it sound like me?</summary>
                <p>Short, from your chat. Edit, then send yourself. Thawlo never sends.</p>
              </details>
              <details>
                <summary>What does founding lifetime mean?</summary>
                <p>$49 once, 10 checks a day, 100 a month, as long as Thawlo runs. 25 spots.</p>
              </details>
              <details>
                <summary>What if no client replies?</summary>
                <p>Email within 7 days with the real reason. Money back.</p>
              </details>
              <details>
                <summary>Is it too expensive?</summary>
                <p>Monthly is $9.99. Founding is $49 once, less than 5 months of monthly, then free for life. One silent client who replies and pays is usually worth far more than that. And you do not have to guess: {freeCheckOn ? "run the free check first, " : ""}{trialOn ? "use the 7-day trial with no card, " : ""}and every paid plan has a 7-day money-back promise.</p>
              </details>
              <details>
                <summary>Will it spam my clients?</summary>
                <p>Never. You send each message yourself, or not at all.</p>
              </details>
              <details>
                <summary>How fast do I get an answer?</summary>
                <p>About 40 seconds.</p>
              </details>
              <details>
                <summary>Who is this for?</summary>
                <p>Anyone whose warm client heard the price, then went silent. Not cold outreach.</p>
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
            <p className="microcopy" style={{ fontSize: 16 }}>That one client in your head.</p>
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
              <p>Paste the chat. See why. Send the message yourself.</p>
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
      <VisitOffer
        on={settings.offerOn === "on"}
        first={{ percent: settings.offerFirstPercent, code: settings.offerFirstCode, message: settings.offerFirstMessage }}
        second={{ percent: settings.offerSecondPercent, code: settings.offerSecondCode, message: settings.offerSecondMessage }}
        delaySec={offerDelaySeconds(settings.offerDelaySec)}
      />
    </>
  );
}
