/** Premium motion-graphics hero: silent thread -> score -> message -> reply.
 * Pure CSS loop (12s), no JS, respects prefers-reduced-motion. */
export default function HeroAnimation() {
  return (
    <div className="panel hero-anim" aria-label="Animation: a silent client replies again">
      <div className="panel-head">
        <span className="mono"><span className="dot" />Client went silent</span>
        <span className="mono">No reply · 21 days</span>
      </div>
      <div className="ha-stage">
        <div className="ha-bubble ha-them ha-s1">Sounds good. Let me check with my partner.</div>
        <div className="ha-seen ha-s1 mono">Seen · 21 days ago</div>

        <div className="ha-score ha-s2">
          <svg viewBox="0 0 120 120" className="ha-ring" aria-hidden="true">
            <circle cx="60" cy="60" r="52" className="ha-ring-bg" />
            <circle cx="60" cy="60" r="52" className="ha-ring-fill" />
          </svg>
          <div className="ha-score-num"><b>66</b><span>reply chance</span></div>
        </div>
        <p className="ha-verdict ha-s2"><strong>Not lost. Just stuck.</strong><span>Now you know why, and what to send.</span></p>

        <div className="ha-bubble ha-you ha-s3">
          Quick one. I found where clients stop replying. Want it in 3 short lines?
          <span className="ha-typing" aria-hidden="true"><i /><i /><i /></span>
        </div>
        <div className="ha-bubble ha-them ha-reply ha-s4">Yes please. And send that summary again?</div>
        <div className="ha-won ha-s4 mono">Reply came · client is back</div>
      </div>
      <div className="ha-progress" aria-hidden="true"><span /></div>
    </div>
  );
}
