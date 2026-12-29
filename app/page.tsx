import Demo from "@/components/Demo";
import MobileCTA from "@/components/MobileCTA";
import ScoreRing from "@/components/ScoreRing";

const foundingUrl =
  process.env.NEXT_PUBLIC_FOUNDING_URL || "mailto:nobir.contact@gmail.com?subject=Thawlo%20founding%20access";
const monthlyUrl =
  process.env.NEXT_PUBLIC_MONTHLY_URL || "mailto:nobir.contact@gmail.com?subject=Thawlo%20monthly";
const foundingRemaining = process.env.FOUNDING_REMAINING;

export default function Home() {
  return (
    <>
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
            <a className="nav-login" href="mailto:nobir.contact@gmail.com">Log in</a>
            <a className="btn btn-primary btn-pill" href="#demo">Free diagnosis</a>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="hero">
          <div className="wrap hero-grid">
            <div>
              <span className="mono eyebrow">For freelancers · coaches · consultants</span>
              <h1>Your silent leads aren&rsquo;t dead. They&rsquo;re <span className="frozen">frozen.</span></h1>
              <p className="hero-sub">
                Paste the thread. Get the diagnosis, score, and 3 messages that restart it.
              </p>
              <div className="hero-ctas">
                <a className="btn btn-primary" href="#demo">Run my free diagnosis →</a>
                <a className="btn btn-ghost" href="#sample">See a sample revival</a>
              </div>
              <p className="microcopy">Free · No sign-up · 7-day trial, no card · About 40 seconds</p>
            </div>

            <div className="panel" aria-label="Example: a silent thread thawed">
              <div className="panel-head">
                <span className="mono"><span className="dot" />Live diagnosis</span>
                <span className="mono">Thread · Instagram DM</span>
              </div>
              <div className="thread">
                <div className="bubble them">That sounds good. Let me check with my partner this week.</div>
                <div className="bubble you">Of course. Sending a one-page summary now.</div>
                <span className="mono seen">Seen · 21 days ago</span>
              </div>
              <div className="temp-row">
                <div className="temp-track" aria-hidden="true"><div className="temp-fill" /></div>
                <ScoreRing score={66} />
              </div>
              <p className="mono" style={{ color: "var(--muted)" }}>
                Stall: price landed, then a deferral. Easier yes needed.
              </p>
              <div className="touch-cards">
                <div className="touch-card">
                  <span className="mono">Touch 1 · Day 0</span>
                  Quick one. I mapped where enquiries leak. Want the 3-line version?
                </div>
                <div className="touch-card">
                  <span className="mono">Touch 2 · Day 3</span>
                  Made you a one-page teardown. No pitch attached. Drop it here?
                </div>
                <div className="touch-card">
                  <span className="mono">Touch 3 · Day 8</span>
                  Closing the loop. Reply &ldquo;later&rdquo; and I check back next quarter.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Proof strip — true lines only, no fake logos */}
        <div className="proof">
          <div className="wrap">
            <p>
              Built by <b>Nobir Hossen</b>, a freelancer who lost warm deals to silence.
              No fake logos. The free diagnosis is the proof.
            </p>
          </div>
        </div>

        {/* Demo */}
        <section id="demo">
          <div className="wrap">
            <div className="section-head" style={{ marginInline: "auto", textAlign: "center" }}>
              <h2>Try it on your ghost.</h2>
              <p>One silent thread in. A revival plan out.</p>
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
                <span className="mono c-ice">01 · Diagnosis</span>
                <h3>Why it actually stalled</h3>
                <p>Evidence from your thread, not generic follow-up advice.</p>
              </div>
              <div className="bento-card">
                <span className="mono c-thaw">02 · Thaw score</span>
                <h3>0–100, honestly</h3>
                <p>Know which leads deserve effort, and which to release.</p>
              </div>
              <div className="bento-card">
                <span className="mono c-amber">03 · 3 touches</span>
                <h3>Ready to send</h3>
                <p>Day 0, 3 and 8. Short, human, in your voice.</p>
              </div>
              <div className="bento-card">
                <span className="mono c-revive">04 · Re-entry asset</span>
                <h3>A reason to reply</h3>
                <p>One useful page they can forward to a partner.</p>
              </div>
              <div className="bento-card">
                <span className="mono c-obj">05 · Objections</span>
                <h3>Replies ready</h3>
                <p>Price, timing, partner. Answered before they ask.</p>
              </div>
            </div>
            <div className="center-cta">
              <a className="btn btn-primary" href="#demo">Run my free diagnosis</a>
            </div>
          </div>
        </section>

        {/* Before / after (sample, labelled as sample) */}
        <section id="sample" style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="section-head">
              <h2>Silence is not a no.</h2>
              <p>A sample thread, thawed. Yours will differ.</p>
            </div>
            <div className="ba-grid">
              <div className="ba-card">
                <span className="mono c-ice">Before · frozen</span>
                <div className="thread">
                  <div className="bubble them">How much do you charge?</div>
                  <div className="bubble you">90-day system is $1,500. Want the breakdown?</div>
                  <div className="bubble them">Sounds good. Let me check with my partner.</div>
                  <span className="mono seen">Seen · 21 days ago</span>
                </div>
              </div>
              <div className="ba-card after">
                <span className="mono c-revive">After · thawed</span>
                <div className="thread">
                  <div className="bubble you">Quick one. I mapped where enquiries leak. Want the 3-line version?</div>
                  <div className="bubble them">Yes please. And send that summary again?</div>
                  <div className="bubble you">Done. 15 minutes Thursday to walk through it?</div>
                </div>
              </div>
            </div>
            <p style={{ marginTop: 20 }}>
              <a className="link-btn" href="#demo">See the full sample in the demo →</a>
            </p>
          </div>
        </section>

        {/* How it works */}
        <section style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="section-head"><h2>Paste. Diagnose. Send. That is all.</h2></div>
            <div className="steps">
              <div className="step">
                <span className="mono">Step 1</span>
                <h3>Paste</h3>
                <p>One silent thread. No sign-up, no form.</p>
              </div>
              <div className="step">
                <span className="mono">Step 2</span>
                <h3>Diagnose</h3>
                <p>Score, stall reason, 3 touches. Instantly.</p>
              </div>
              <div className="step">
                <span className="mono">Step 3</span>
                <h3>Send it yourself</h3>
                <p>Your account. Your voice. Manual send only.</p>
              </div>
            </div>
            <div className="center-cta">
              <a className="btn btn-primary" href="#demo">Run my free diagnosis</a>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="section-head">
              <h2>Revive one silent deal. It pays for Thawlo many times over.</h2>
            </div>
            <div className="pricing">
              <div className="price-card">
                <span className="mono">Free diagnosis + 7-day trial</span>
                <p className="price">$0</p>
                <ul>
                  <li>Free diagnosis now, no sign-up</li>
                  <li>7-day trial: 5 full revivals</li>
                  <li>No card upfront, magic-link sign-in</li>
                  <li>First revival in under a minute, full stack unlocked</li>
                </ul>
                <a className="btn btn-ghost" href="#demo">Run free diagnosis</a>
              </div>
              <div className="price-card featured">
                <span className="mono">
                  Founding lifetime{foundingRemaining ? ` · ${foundingRemaining} of 25 left` : " · 25 spots total"}
                </span>
                <p className="price"><span className="anchor">$97</span>$49 <small>once</small> <span className="save">Save 49%</span></p>
                <ul className="stack">
                  <li><span>Revival agent · 25 runs/month, for life</span><b>$228/yr value</b></li>
                  <li><span>Re-entry asset builder</span><b>$97</b></li>
                  <li><span>Objection reply bank</span><b>$49</b></li>
                  <li><span>Past-client reactivation campaign</span><b>$97</b></li>
                  <li><span>Voice-match profile</span><b>$49</b></li>
                  <li><span>Founding updates, locked price</span><b>Included</b></li>
                  <li className="total"><span>Total value</span><b>$520</b></li>
                </ul>
                <a className="btn btn-primary" href={foundingUrl}>Get full revival · $49</a>
                <p className="microcopy" style={{ textAlign: "center" }}>One click to checkout · Name + email + pay · No account first</p>
              </div>
              <div className="price-card">
                <span className="mono">Monthly</span>
                <p className="price">$19 <small>/month</small></p>
                <ul>
                  <li>25 diagnoses every month</li>
                  <li>Re-entry asset + objection replies</li>
                  <li>Cancel anytime</li>
                  <li>Same full diagnosis</li>
                </ul>
                <a className="btn btn-ghost" href={monthlyUrl}>Start monthly</a>
              </div>
              <div className="price-card">
                <span className="mono">14-day sprint</span>
                <p className="price">$29 <small>once</small></p>
                <ul>
                  <li>14 days, 15 full revivals</li>
                  <li>Full stack: asset + objections + voice</li>
                  <li>Upgrade to founding within 14 days, $29 credited</li>
                  <li>14-day money-back guarantee</li>
                </ul>
                <a className="btn btn-ghost" href={monthlyUrl}>Start 14-day sprint</a>
              </div>
            </div>
            <p className="guarantee">
              14-day money-back guarantee, unconditional. Email within 14 days, full refund, no forms, no questions. Founding is capped at 25 spots and 25 runs a month so quality stays honest. Regular price $97 after the founding cohort.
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
                <p>Your thread is used only to produce your diagnosis. We do not sell it or train models on it. You can remove names before pasting; the diagnosis still works. One honest caveat: some free AI providers may use submitted content under their own terms, which is why paid, no-training routes are preferred for real threads. See the README privacy notes in the repo.</p>
              </details>
              <details>
                <summary>Will it sound like me?</summary>
                <p>The messages are short drafts built from your thread, not scripts to blast. Edit them in your voice before sending. Thawlo never sends anything for you, so every message leaves from your account, written your way.</p>
              </details>
              <details>
                <summary>What does founding lifetime mean?</summary>
                <p>Pay $49 once (regular $97), keep 25 diagnoses a month for as long as Thawlo runs, at no further cost. It is capped at 25 runs a month so quality and costs stay honest. Only 25 founding spots exist at this price. After payment you sign in with Google or a magic link sent to your checkout email. No password to create.</p>
              </details>
              <details>
                <summary>What if it revives nothing?</summary>
                <p>Email within 14 days of purchase and you get a refund. No forms, no exit interview. A diagnosis that honestly tells you a lead is dead is also value: it frees your week.</p>
              </details>
              <details>
                <summary>Who is this for?</summary>
                <p>Freelancers, coaches and consultants whose warm leads go silent after price, a proposal, or a good call. If your pipeline is cold outreach volume, Thawlo is not your tool. It revives warm threads only.</p>
              </details>
            </div>
            <div className="center-cta">
              <a className="btn btn-primary" href="#demo">Run my free diagnosis</a>
            </div>
          </div>
        </section>

        {/* Closer */}
        <section className="closer">
          <div className="wrap">
            <h2>Thaw one lead today.</h2>
            <p className="microcopy" style={{ fontSize: 16 }}>The thread you are thinking of right now. That one.</p>
            <a className="btn btn-primary" href="#demo">Run my free diagnosis</a>
            <p className="microcopy">Free · No sign-up · 7-day trial, no card · About 40 seconds</p>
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
