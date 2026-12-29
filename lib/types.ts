export interface Touch {
  day: string;
  channel: string;
  message: string;
  why: string;
}

export interface ObjectionReply {
  objection: string;
  reply: string;
}

export interface Diagnosis {
  score: number; // 0-100 thaw score
  verdict: string;
  stallReason: string;
  evidence: string[];
  signals: {
    daysSilent: number | null;
    lastSender: "you" | "them" | "unknown";
    unansweredQuestion: boolean;
    priceMentioned: boolean;
  };
  touches: Touch[]; // exactly 3
  reentryAsset: { title: string; description: string; outline: string[] };
  objections: ObjectionReply[];
  /** Per-user outcome calibration nudge already included in `score`
   *  (lib/outcome-learning.ts). Absent/0 = raw model or rule score. */
  scoreAdjustment?: number;
  /** Resolved past outcomes (replied+closed) behind the nudge. */
  calibrationSamples?: number;
}

export type DiagnoseSource = "llm" | "deterministic" | "cache";

export interface DiagnoseResponse {
  status: "complete" | "queued" | "waitlist";
  source: DiagnoseSource;
  cached: boolean;
  provider?: string;
  notice?: string;
  result: Diagnosis;
  queue?: { position: number; etaMinutes: number };
  gated?: boolean;
  revivalId?: string | null;
}
