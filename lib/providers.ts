import type { Diagnosis } from "./types";
import { deterministicDiagnosis } from "./deterministic";
import { THAWLO_SYSTEM_PROMPT, buildUserPrompt } from "./ai-playbook";

/**
 * LLM provider router. Env-ready order (first configured wins, each
 * failure falls through to the next, deterministic diagnosis last):
 *   1 Groq        GROQ_API_KEY
 *   2 Gemini      GEMINI_API_KEY
 *   3 OpenRouter  OPENROUTER_API_KEY
 *   4 Cohere      COHERE_API_KEY
 *   5 GLM         GLM_API_KEY or ZHIPU_API_KEY
 *   6 Mistral     MISTRAL_API_KEY
 *   7 Cloudflare  CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN
 * No keys in code, ever. Any subset works; none set = deterministic only.
 * Optional per-provider model override: <NAME>_MODEL. Timeouts:
 * AI_PROVIDER_TIMEOUT_MS (per provider, default 15000) and
 * AI_TOTAL_TIMEOUT_MS (whole chain, default 50000).
 * Per-provider circuit breaker: 3 straight failures = skip for 60s.
 * Never throws to the caller. See docs/ai-brain.md.
 */

interface Provider {
  name: string;
  call: (thread: string, timeoutMs: number) => Promise<string>;
}

function envInt(name: string, fallback: number, lo: number, hi: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.max(lo, Math.min(hi, n)) : fallback;
}

async function fetchText(url: string, init: RequestInit, ms: number): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/** OpenAI-compatible chat completions (Groq, OpenRouter, GLM, Mistral). */
function openAiStyle(
  url: string,
  key: string,
  model: string,
  extra: Record<string, string> = {},
): Provider["call"] {
  return async (thread, timeoutMs) => {
    const body = await fetchText(
      url,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extra },
        body: JSON.stringify({
          model,
          temperature: 0.35,
          max_tokens: 1100,
          messages: [
            { role: "system", content: THAWLO_SYSTEM_PROMPT },
            { role: "user", content: buildUserPrompt(thread) },
          ],
        }),
      },
      timeoutMs,
    );
    const data = JSON.parse(body) as {
      choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
    };
    const raw = data.choices?.[0]?.message?.content;
    const content = Array.isArray(raw) ? raw.map((p) => p.text ?? "").join("") : raw;
    if (!content) throw new Error("empty completion");
    return content;
  };
}

function buildProviders(): Provider[] {
  const providers: Provider[] = [];
  const env = process.env;

  if (env.GROQ_API_KEY) {
    providers.push({
      name: "groq",
      call: openAiStyle(
        "https://api.groq.com/openai/v1/chat/completions",
        env.GROQ_API_KEY,
        env.GROQ_MODEL || "llama-3.3-70b-versatile",
      ),
    });
  }

  if (env.GEMINI_API_KEY) {
    const model = env.GEMINI_MODEL || "gemini-2.5-flash";
    const key = env.GEMINI_API_KEY;
    providers.push({
      name: "gemini",
      call: async (thread, timeoutMs) => {
        const body = await fetchText(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: THAWLO_SYSTEM_PROMPT }] },
              contents: [{ parts: [{ text: buildUserPrompt(thread) }] }],
              generationConfig: {
                temperature: 0.35,
                maxOutputTokens: 1100,
                responseMimeType: "application/json",
              },
            }),
          },
          timeoutMs,
        );
        const data = JSON.parse(body) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const content = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
        if (!content) throw new Error("empty completion");
        return content;
      },
    });
  }

  if (env.OPENROUTER_API_KEY) {
    providers.push({
      name: "openrouter",
      call: openAiStyle(
        "https://openrouter.ai/api/v1/chat/completions",
        env.OPENROUTER_API_KEY,
        env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free",
        { "X-Title": "Thawlo" },
      ),
    });
  }

  if (env.COHERE_API_KEY) {
    const key = env.COHERE_API_KEY;
    providers.push({
      name: "cohere",
      call: async (thread, timeoutMs) => {
        const body = await fetchText(
          "https://api.cohere.com/v2/chat",
          {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: env.COHERE_MODEL || "command-r7b-12-2024",
              temperature: 0.35,
              max_tokens: 1100,
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: THAWLO_SYSTEM_PROMPT },
                { role: "user", content: buildUserPrompt(thread) },
              ],
            }),
          },
          timeoutMs,
        );
        const data = JSON.parse(body) as {
          message?: { content?: Array<{ type?: string; text?: string }> };
        };
        const content = data.message?.content?.map((p) => p.text ?? "").join("");
        if (!content) throw new Error("empty completion");
        return content;
      },
    });
  }

  const glmKey = env.GLM_API_KEY || env.ZHIPU_API_KEY;
  if (glmKey) {
    providers.push({
      name: "glm",
      call: openAiStyle(
        "https://open.bigmodel.cn/api/paas/v4/chat/completions",
        glmKey,
        env.GLM_MODEL || "glm-4-flash",
      ),
    });
  }

  if (env.MISTRAL_API_KEY) {
    providers.push({
      name: "mistral",
      call: openAiStyle(
        "https://api.mistral.ai/v1/chat/completions",
        env.MISTRAL_API_KEY,
        env.MISTRAL_MODEL || "mistral-small-latest",
      ),
    });
  }

  if (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN) {
    const model = env.CLOUDFLARE_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
    const account = env.CLOUDFLARE_ACCOUNT_ID;
    const token = env.CLOUDFLARE_API_TOKEN;
    providers.push({
      name: "cloudflare",
      call: async (thread, timeoutMs) => {
        const body = await fetchText(
          `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              max_tokens: 1100,
              messages: [
                { role: "system", content: THAWLO_SYSTEM_PROMPT },
                { role: "user", content: buildUserPrompt(thread) },
              ],
            }),
          },
          timeoutMs,
        );
        const data = JSON.parse(body) as {
          result?: { response?: string | Record<string, unknown> };
        };
        const response = data.result?.response;
        // Some Workers AI models return already-parsed JSON, not a string.
        const content =
          typeof response === "string"
            ? response
            : response && typeof response === "object"
              ? JSON.stringify(response)
              : "";
        if (!content) throw new Error("empty completion");
        return content;
      },
    });
  }

  return providers;
}

/** Names of configured providers, in router order. Never exposes keys. */
export function configuredProviders(): string[] {
  return buildProviders().map((p) => p.name);
}

export function llmConfigured(): boolean {
  return buildProviders().length > 0;
}

// --- circuit breaker (per instance) ---
const breakers = new Map<string, { failures: number; openUntil: number }>();
function breakerOpen(name: string): boolean {
  const b = breakers.get(name);
  return Boolean(b && b.openUntil > Date.now());
}
function recordFailure(name: string) {
  const b = breakers.get(name) ?? { failures: 0, openUntil: 0 };
  b.failures += 1;
  if (b.failures >= 3) b.openUntil = Date.now() + 60_000;
  breakers.set(name, b);
}
function recordSuccess(name: string) {
  breakers.set(name, { failures: 0, openUntil: 0 });
}

// --- validate + merge safely against the deterministic fallback ---

const DAYS = ["Day 0", "Day 3", "Day 8"];
/** Phrases that break the no-spam/no-guilt rule: reject the whole reply
 *  and let the next provider (or deterministic) answer instead. */
const BANNED_MESSAGE =
  /just checking in|bumping this|you ignored|last chance|spots? left|act now|limited time/i;
/** Clear refusal in the thread caps the score, whatever the model says. */
const EXPLICIT_NO =
  /\b(not interested|no thanks|please stop|stop (messaging|contacting|emailing)|unsubscribe|do not contact|went with (someone|another)|chose (someone|another)|already hired)\b/i;

function cleanText(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/[—–]/g, ", ").replace(/\s+/g, " ").trim().slice(0, max);
}

function coerce(raw: string, thread: string, fallback: Diagnosis): Diagnosis | null {
  try {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed = JSON.parse(raw.slice(start, end + 1)) as Partial<Diagnosis>;
    const rawScore =
      typeof parsed.score === "number"
        ? parsed.score
        : typeof parsed.score === "string"
          ? Number(parsed.score)
          : NaN;
    if (!Number.isFinite(rawScore)) return null;
    if (!Array.isArray(parsed.touches) || parsed.touches.length !== 3) return null;

    const touches = parsed.touches.map((t, i) => ({
      day: DAYS[i], // timing is fixed by the playbook, never by the model
      channel: cleanText(t?.channel, 60) || "Same thread",
      message: cleanText(t?.message, 600),
      why: cleanText(t?.why, 200) || fallback.touches[i].why,
    }));
    if (touches.some((t) => !t.message || BANNED_MESSAGE.test(t.message))) return null;

    let score = Math.max(0, Math.min(100, Math.round(rawScore)));
    // Merge guard: a wild score far from the rule-based read is pulled
    // back to within 35 points of it; evidence-free optimism loses.
    score = Math.max(fallback.score - 35, Math.min(fallback.score + 35, score));
    let verdict = cleanText(parsed.verdict, 140) || fallback.verdict;
    if (EXPLICIT_NO.test(thread) && score > 12) {
      score = 12;
      verdict = "They already said no. Let this one go.";
    }

    const evidence = Array.isArray(parsed.evidence)
      ? parsed.evidence.map((e) => cleanText(e, 220)).filter(Boolean).slice(0, 4)
      : [];
    const objections = Array.isArray(parsed.objections)
      ? parsed.objections
          .map((o) => ({
            objection: cleanText(o?.objection, 160),
            reply: cleanText(o?.reply, 400),
          }))
          .filter((o) => o.objection && o.reply && !BANNED_MESSAGE.test(o.reply))
          .slice(0, 3)
      : [];
    const outline = Array.isArray(parsed.reentryAsset?.outline)
      ? parsed.reentryAsset.outline.map((o) => cleanText(o, 140)).filter(Boolean).slice(0, 5)
      : [];

    return {
      score,
      verdict,
      stallReason: cleanText(parsed.stallReason, 400) || fallback.stallReason,
      evidence: evidence.length >= 2 ? evidence : fallback.evidence,
      signals: fallback.signals, // always deterministic, never model-graded
      touches,
      reentryAsset:
        cleanText(parsed.reentryAsset?.title, 140) && outline.length >= 2
          ? {
              title: cleanText(parsed.reentryAsset?.title, 140),
              description: cleanText(parsed.reentryAsset?.description, 220),
              outline,
            }
          : fallback.reentryAsset,
      objections: objections.length ? objections : fallback.objections,
    };
  } catch {
    return null;
  }
}

export async function runDiagnosis(
  thread: string,
): Promise<{ result: Diagnosis; source: "llm" | "deterministic"; provider?: string }> {
  const fallback = deterministicDiagnosis(thread);
  const perProviderMs = envInt("AI_PROVIDER_TIMEOUT_MS", 15_000, 3_000, 45_000);
  const deadline = Date.now() + envInt("AI_TOTAL_TIMEOUT_MS", 50_000, 5_000, 110_000);
  for (const provider of buildProviders()) {
    const remaining = deadline - Date.now();
    if (remaining < 2_000) break; // out of budget: deterministic answers
    if (breakerOpen(provider.name)) continue;
    try {
      const raw = await provider.call(thread, Math.min(perProviderMs, remaining));
      const result = coerce(raw, thread, fallback);
      if (!result) throw new Error("invalid JSON shape");
      recordSuccess(provider.name);
      return { result, source: "llm", provider: provider.name };
    } catch {
      recordFailure(provider.name);
      // fall through to the next provider
    }
  }
  return { result: fallback, source: "deterministic" };
}
