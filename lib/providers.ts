import type { Diagnosis } from "./types";
import { deterministicDiagnosis, preAnalysis } from "./deterministic";
import { systemPromptFor, buildUserPrompt, type BrainCategory } from "./ai-playbook";

export type { BrainCategory };

/**
 * BRAIN CATEGORIES (Nobir, 2027-01-02). Numbered, top is best:
 *  1 Premium (monthly/founding/owner): strongest models first.
 *  2 Premium fallback: next-best strong models, only when Category 1
 *    providers all fail. Premium then falls 1 -> 2 -> 3 -> 4 -> rules.
 *  3 Trial (7-day, full access): mid/small fast models, then 4, then rules.
 *    Trial never climbs into 1/2.
 *  4 Free (no login / signed-in free): smallest models, same rubric and
 *    code-checked signals so quality stays high, then rules.
 * Model per category+provider is env-overridable: <NAME>_MODEL_CAT<n>
 * (e.g. GROQ_MODEL_CAT1). Plain <NAME>_MODEL still overrides Category 1.
 * Keys activate a provider automatically; no key = skipped, rules answer.
 */
export const BRAIN_CATEGORIES: Record<BrainCategory, { who: string; order: string[]; maxTokens: number }> = {
  1: { who: "Premium paid", order: ["groq", "gemini", "openrouter", "cloudflare", "cohere", "glm", "mistral"], maxTokens: 1400 },
  2: { who: "Premium fallback", order: ["cohere", "glm", "mistral", "groq", "gemini", "cloudflare", "openrouter"], maxTokens: 1200 },
  3: { who: "7-day trial", order: ["gemini", "mistral", "cohere", "glm", "groq", "openrouter", "cloudflare"], maxTokens: 1000 },
  4: { who: "Free check", order: ["groq", "gemini", "cohere", "glm", "mistral", "openrouter", "cloudflare"], maxTokens: 850 },
};

const CATEGORY_MODELS: Record<string, Record<BrainCategory, string>> = {
  groq: { 1: "llama-3.3-70b-versatile", 2: "llama-3.3-70b-versatile", 3: "llama-3.1-8b-instant", 4: "llama-3.1-8b-instant" },
  gemini: { 1: "gemini-2.5-flash", 2: "gemini-2.5-flash", 3: "gemini-2.5-flash-lite", 4: "gemini-2.5-flash-lite" },
  openrouter: { 1: "meta-llama/llama-3.3-70b-instruct:free", 2: "meta-llama/llama-3.3-70b-instruct:free", 3: "meta-llama/llama-3.2-3b-instruct:free", 4: "meta-llama/llama-3.2-3b-instruct:free" },
  cohere: { 1: "command-r-plus-08-2024", 2: "command-r-08-2024", 3: "command-r7b-12-2024", 4: "command-r7b-12-2024" },
  glm: { 1: "glm-4-plus", 2: "glm-4-air", 3: "glm-4-flash", 4: "glm-4-flash" },
  mistral: { 1: "mistral-large-latest", 2: "mistral-medium-latest", 3: "mistral-small-latest", 4: "mistral-small-latest" },
  cloudflare: { 1: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", 2: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", 3: "@cf/meta/llama-3.1-8b-instruct-fast", 4: "@cf/meta/llama-3.2-3b-instruct" },
};

function modelFor(name: string, category: BrainCategory): string {
  const env = process.env;
  const upper = name.toUpperCase();
  return env[`${upper}_MODEL_CAT${category}`]
    || (category === 1 ? env[`${upper}_MODEL`] : undefined)
    || CATEGORY_MODELS[name][category];
}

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
  call: (thread: string, timeoutMs: number, category: BrainCategory) => Promise<string>;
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
  name: string,
  extra: Record<string, string> = {},
): Provider["call"] {
  return async (thread, timeoutMs, category) => {
    const body = await fetchText(
      url,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extra },
        body: JSON.stringify({
          model: modelFor(name, category),
          temperature: 0.35,
          max_tokens: BRAIN_CATEGORIES[category].maxTokens,
          messages: [
            { role: "system", content: systemPromptFor(category) },
            { role: "user", content: buildUserPrompt(thread, category, preAnalysis(thread)) },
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

function buildProviders(category: BrainCategory = 1): Provider[] {
  const providers: Provider[] = [];
  const env = process.env;

  if (env.GROQ_API_KEY) {
    providers.push({
      name: "groq",
      call: openAiStyle(
        "https://api.groq.com/openai/v1/chat/completions",
        env.GROQ_API_KEY,
        "groq",
      ),
    });
  }

  if (env.GEMINI_API_KEY) {
    const key = env.GEMINI_API_KEY;
    providers.push({
      name: "gemini",
      call: async (thread, timeoutMs, category) => {
        const model = modelFor("gemini", category);
        const body = await fetchText(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPromptFor(category) }] },
              contents: [{ parts: [{ text: buildUserPrompt(thread, category, preAnalysis(thread)) }] }],
              generationConfig: {
                temperature: 0.35,
                maxOutputTokens: BRAIN_CATEGORIES[category].maxTokens,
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
        "openrouter",
        { "X-Title": "Thawlo" },
      ),
    });
  }

  if (env.COHERE_API_KEY) {
    const key = env.COHERE_API_KEY;
    providers.push({
      name: "cohere",
      call: async (thread, timeoutMs, category) => {
        const body = await fetchText(
          "https://api.cohere.com/v2/chat",
          {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: modelFor("cohere", category),
              temperature: 0.35,
              max_tokens: BRAIN_CATEGORIES[category].maxTokens,
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: systemPromptFor(category) },
                { role: "user", content: buildUserPrompt(thread, category, preAnalysis(thread)) },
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
        "glm",
      ),
    });
  }

  if (env.MISTRAL_API_KEY) {
    providers.push({
      name: "mistral",
      call: openAiStyle(
        "https://api.mistral.ai/v1/chat/completions",
        env.MISTRAL_API_KEY,
        "mistral",
      ),
    });
  }

  if (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN) {
    const account = env.CLOUDFLARE_ACCOUNT_ID;
    const token = env.CLOUDFLARE_API_TOKEN;
    providers.push({
      name: "cloudflare",
      call: async (thread, timeoutMs, category) => {
        const model = modelFor("cloudflare", category);
        const body = await fetchText(
          `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              max_tokens: BRAIN_CATEGORIES[category].maxTokens,
              messages: [
                { role: "system", content: systemPromptFor(category) },
                { role: "user", content: buildUserPrompt(thread, category, preAnalysis(thread)) },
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

  const order = BRAIN_CATEGORIES[category].order;
  return providers.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
}

/** Names of configured providers for a category, in router order. */
export function configuredProviders(category: BrainCategory = 1): string[] {
  return buildProviders(category).map((p) => p.name);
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
  category: BrainCategory = 4,
): Promise<{
  result: Diagnosis;
  source: "llm" | "deterministic";
  provider?: string;
  category: BrainCategory;
  engine: string;
}> {
  const fallback = deterministicDiagnosis(thread);
  const perProviderMs = envInt("AI_PROVIDER_TIMEOUT_MS", 15_000, 3_000, 45_000);
  const deadline = Date.now() + envInt("AI_TOTAL_TIMEOUT_MS", 50_000, 5_000, 110_000);
  // Fall DOWN only: premium 1->2->3->4, trial 3->4, free 4. Then rules.
  for (let cat = category; cat <= 4; cat++) {
    const c = cat as BrainCategory;
    for (const provider of buildProviders(c)) {
      const remaining = deadline - Date.now();
      if (remaining < 2_000) break;
      if (breakerOpen(provider.name)) continue;
      try {
        const raw = await provider.call(thread, Math.min(perProviderMs, remaining), c);
        const result = coerce(raw, thread, fallback);
        if (!result) throw new Error("invalid JSON shape");
        recordSuccess(provider.name);
        return { result, source: "llm", provider: provider.name, category: c, engine: provider.name };
      } catch {
        recordFailure(provider.name);
        // next provider, then next category down
      }
    }
    if (deadline - Date.now() < 2_000) break;
  }
  return { result: fallback, source: "deterministic", category, engine: "deterministic" };
}
