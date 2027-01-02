import type { Diagnosis } from "./types";

export const SAMPLE_THREAD = `Sarah: Hi! Loved your post about content systems. We need help getting coaching clients from Instagram.
You: Thanks Sarah. Happy to help. What does your current funnel look like?
Sarah: Mostly referrals. I post 3x a week but enquiries are random. How much do you charge?
You: For a 90-day system it's $1,500. Includes positioning, 12 posts/month and DM scripts. Want me to send the full breakdown?
Sarah: That sounds good. Let me check with my partner this week.
You: Of course. I'll send a one-page summary so it's easy to share.
You: [sent summary.pdf]
Seen · 21 days ago`;

const TOPICS: Array<[RegExp, string]> = [
  [/coach/i, "your coaching offer"],
  [/website|landing page/i, "your website"],
  [/brand/i, "your branding"],
  [/ads?|advertis/i, "your ads"],
  [/instagram|content|social/i, "your content"],
  [/seo/i, "your SEO"],
  [/email/i, "your email list"],
  [/consult/i, "your consulting offer"],
];

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

/**
 * Instant rule-based pre-diagnosis. Runs with no LLM key, and is also the
 * graceful-degradation result when every provider is down or capped.
 * Signals: days silent, last sender, unanswered question, price mention,
 * warmth language, deferral language, thread depth.
 */
export function deterministicDiagnosis(raw: string): Diagnosis {
  const text = raw.trim();
  const lower = text.toLowerCase();
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);

  const daysMatch = lower.match(/(\d{1,3})\s*(?:days?|d)\s*(?:ago|silent|since)/) ??
    lower.match(/seen[^0-9]*(\d{1,3})\s*days?/);
  const weeksMatch = lower.match(/(\d{1,2})\s*weeks?\s*(?:ago|silent)/);
  const daysSilent = daysMatch
    ? parseInt(daysMatch[1], 10)
    : weeksMatch
      ? parseInt(weeksMatch[1], 10) * 7
      : /seen|read receipt|no reply|ghost/i.test(text)
        ? 14
        : null;

  const lastMeaningful = [...lines].reverse().find(
    (l) => !/^(seen|read|delivered)/i.test(l),
  ) ?? "";
  const lastSender: Diagnosis["signals"]["lastSender"] = /^(you|me|i)\s*:/i.test(lastMeaningful)
    ? "you"
    : /^[A-Za-z][\w .'-]{0,30}:/.test(lastMeaningful)
      ? "them"
      : "unknown";

  const tail = lines.slice(-4).join(" ");
  const unansweredQuestion = /\?/.test(tail) && lastSender === "you";
  const priceMentioned = /[$£€]\s?\d|\b\d{3,}\s*(?:usd|dollars?|per month|\/mo)\b|price|pricing|cost|charge|budget|quote/i.test(text);

  const warmth = (lower.match(/sounds good|loved|love it|great|perfect|interested|let's|lets|yes|exactly|helpful/g) ?? []).length;
  const deferral = (lower.match(/let me check|think about it|not now|later|busy|next month|partner|team|budget is tight/g) ?? []).length;
  const depth = lines.length;

  let score = 80;
  if (daysSilent !== null) score -= Math.min(34, daysSilent * 0.6);
  if (lastSender === "them") score += 12;
  if (unansweredQuestion) score -= 5;
  if (priceMentioned) score -= 4;
  score += Math.min(12, warmth * 4);
  score -= Math.min(12, deferral * 4);
  score += Math.min(10, depth);
  score = clamp(score, 8, 94);

  const topic = TOPICS.find(([re]) => re.test(text))?.[1] ?? null;
  const leakLine = topic ? `where clients stop replying about ${topic}` : "where clients stop replying";
  const assetTopic = topic ?? "your offer";
  const nameMatch = text.match(/^([A-Z][a-z]+)\s*:/m);
  const name = nameMatch && !/^(You|Me)$/.test(nameMatch[1]) ? nameMatch[1] : null;
  const hi = name ? `${name}, ` : "";

  const evidence: string[] = [];
  if (daysSilent !== null) evidence.push(`No reply for about ${daysSilent} days.`);
  evidence.push(
    lastSender === "you"
      ? "Your message was the last one. Now replying feels like work for them."
      : lastSender === "them"
        ? "Their message was the last one. That is a good sign. It is not a no."
        : "It is not clear who wrote last. Treat it as no reply yet, not a no.",
  );
  if (unansweredQuestion) evidence.push("You asked a question. They never answered it.");
  if (priceMentioned) evidence.push("You told the price. Then they went silent. The price may have scared them a little.");
  if (warmth > 0) evidence.push("They sounded happy and interested at first. The interest was real.");
  if (deferral > 0) evidence.push("They said things like \"let me check\" or \"later\". Time may be the problem, not your offer.");
  if (evidence.length < 3) evidence.push("They never said no. Silence is not a no.");

  const stallReason =
    deferral > 0 && priceMentioned
      ? "You told the price. Then they said \"let me check\". They need an easy small yes, not more selling."
      : unansweredQuestion
        ? "Your question felt like homework. Make replying easy. One word should be enough."
        : daysSilent !== null && daysSilent > 30
          ? "They were interested, then silent for long. They need a new reason to reply, not a reminder."
          : "The chat went cold, but they never said no. One short, helpful message can start it again.";

  const verdict =
    score >= 70 ? "Good chance. Message them this week." :
    score >= 45 ? "Silent, not lost. Worth 3 messages." :
    score >= 25 ? "Low chance. Try once, then let go." :
    "Very low chance. Send once. Expect little.";

  return {
    score,
    verdict,
    stallReason,
    evidence: evidence.slice(0, 4),
    signals: { daysSilent, lastSender, unansweredQuestion, priceMentioned },
    touches: [
      {
        day: "Day 0",
        channel: "Same thread",
        message: `${hi}quick one. I found ${leakLine}. Want me to show you in 3 short lines?`,
        why: "Small and clear. They can reply with one word: yes.",
      },
      {
        day: "Day 3",
        channel: "Same chat + helpful note",
        message: `${hi}I made a short one-page note about ${assetTopic}. No selling. Want me to send it here?`,
        why: "Something helpful works better than \"just following up\". They can also share it with a partner.",
      },
      {
        day: "Day 8",
        channel: "Same thread",
        message: `${hi}I will close this on my side. If now is not the time, reply "later" and I will ask again in a few months. If it is a no, tell me. That helps too.`,
        why: "Giving them an easy way to say no gets more replies than pushing.",
      },
    ],
    reentryAsset: {
      title: `One-page helpful note: ${assetTopic}`,
      description: "One short page: the problem, the fix, and the first small step. Easy to share with a partner.",
      outline: ["The problem, in one line", "What it is costing you", "The fix, in 3 steps", "One small first step"],
    },
    objections: [
      { objection: "Too expensive right now.", reply: "Fair enough. Want to start smaller? We do one small piece first. Then you decide." },
      { objection: "Bad timing / too busy.", reply: "No problem. I will ask again on the 1st. One word then: go, or no." },
      { objection: "Need to check with my partner/team.", reply: "Of course. Want a short one-page note you can share? It answers the price and time questions for you." },
    ],
  };
}


export interface PreAnalysis {
  daysSilent: number | null;
  lastSender: "you" | "them" | "unknown";
  unansweredQuestion: boolean;
  priceMentioned: boolean;
  warmthCount: number;
  deferralCount: number;
  explicitNo: boolean;
  ruleScore: number;
  evidence: string[];
}

/** Code-computed signals injected into the model prompt (lib/ai-playbook.ts)
 *  so even the smallest Category 4 model starts from facts, not vibes. */
export function preAnalysis(raw: string): PreAnalysis {
  const d = deterministicDiagnosis(raw);
  const lower = raw.toLowerCase();
  return {
    ...d.signals,
    warmthCount: (lower.match(/sounds good|loved|love it|great|perfect|interested|let's|lets|yes|exactly|helpful/g) ?? []).length,
    deferralCount: (lower.match(/let me check|think about it|not now|later|busy|next month|partner|team|budget is tight/g) ?? []).length,
    explicitNo: /\b(not interested|no thanks|please stop|stop (messaging|contacting|emailing)|unsubscribe|do not contact|went with (someone|another)|chose (someone|another)|already hired)\b/i.test(raw),
    ruleScore: d.score,
    evidence: d.evidence,
  };
}

export const SAMPLES: Array<{ id: string; label: string; thread: string; offer: string }> = [
  { id: "coach", label: "Coach sample", offer: "90-day coaching system, $1,500", thread: SAMPLE_THREAD },
  {
    id: "freelancer", label: "Freelancer sample", offer: "Landing page redesign, $900, 10 days",
    thread: `Marcus: Hey, your portfolio looks strong. We need a new landing page before our launch.\nYou: Thanks Marcus. I can redesign it in 10 days, copy included. Want a quick plan?\nMarcus: Yes please. What will it cost?\nYou: $900 flat. Half to start, half on delivery. Here is the one-page plan.\nMarcus: Looks good. Let me run it past my co-founder.\nYou: Perfect, I will hold the slot this week.\nSeen · 12 days ago`,
  },
  {
    id: "consultant", label: "Consultant sample", offer: "Ops audit + 30-day fix sprint, $2,400",
    thread: `Priya: The audit findings were eye-opening. We definitely need to fix the onboarding leak.\nYou: Glad it landed. The 30-day sprint is $2,400 and I start with onboarding week one.\nPriya: That works for us. Send the agreement and we will sign.\nYou: Sent. Kickoff can be Monday if signed this week.\nPriya: Checking with finance today.\nSeen · 9 days ago`,
  },
];
