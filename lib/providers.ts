import type { Diagnosis } from "./types";
import { deterministicDiagnosis } from "./deterministic";

/**
 * LLM provider router. Order: Groq -> Gemini -> OpenRouter -> Cloudflare.
 * Each provider is env-gated, has a per-provider circuit breaker
 * (3 consecutive failures = open for 60s, then half-open trial),
 * and a hard timeout. Any failure falls through to the next provider,
 * then to the deterministic diagnosis. Never throws to the caller.
 */

interface Provider {
  name: string;
  configured: boolean;
  call: (thread: string) => Promise<string>;
}

const SYSTEM = `You are Thawlo. You help freelancers, coaches and consultants bring back a client who went silent and stopped replying.
Given the chat where the client stopped replying, return ONLY valid JSON, no markdown, matching exactly:
{"score":0-100,"verdict":"short line","stallReason":"1-2 sentences","evidence":["3-4 short evidence lines quoting signals from the thread"],"touches":[{"day":"Day 0","channel":"Same thread","message":"ready-to-send message, under 45 words, human, no hype","why":"one line"},{"day":"Day 3",...},{"day":"Day 8",...}],"reentryAsset":{"title":"...","description":"one line","outline":["4 short items"]},"objections":[{"objection":"...","reply":"..."} x3]}
Rules: use very simple everyday words a normal person hears daily. Short sentences. Never use fancy words like revival, diagnosis, stall, sequence, asset, objection, deferral, pipeline. Say: client went silent, no reply, why they stopped replying, follow-up message, get a reply, bring the client back. Never invent facts not in the chat. The user sends every message himself. No em dashes. No "just checking in". Score = honest chance this client replies again, 0-100.`;

async function fetchText(url: string, init: RequestInit, ms = 25000): Promise<string> {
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

function openAiStyle(url: string, key: string, model: string, extra: Record<string, string> = {}) {
  return async (thread: string) => {
    const body = await fetchText(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extra },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: 900,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `Thread:\n${thread}` },
        ],
      }),
    });
    const data = JSON.parse(body) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("empty completion");
    return content;
  };
}

function buildProviders(): Provider[] {
  const providers: Provider[] = [];

  if (process.env.GROQ_API_KEY) {
    providers.push({
      name: "groq",
      configured: true,
      call: openAiStyle(
        "https://api.groq.com/openai/v1/chat/completions",
        process.env.GROQ_API_KEY,
        process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
      ),
    });
  }

  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    providers.push({
      name: "gemini",
      configured: true,
      call: async (thread) => {
        const body = await fetchText(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "x-goog-api-key": process.env.GEMINI_API_KEY!, "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM }] },
              contents: [{ parts: [{ text: `Thread:\n${thread}` }] }],
              generationConfig: { temperature: 0.4, maxOutputTokens: 900, responseMimeType: "application/json" },
            }),
          },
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

  if (process.env.OPENROUTER_API_KEY) {
    providers.push({
      name: "openrouter",
      configured: true,
      call: openAiStyle(
        "https://openrouter.ai/api/v1/chat/completions",
        process.env.OPENROUTER_API_KEY,
        process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free",
        { "X-Title": "Thawlo" },
      ),
    });
  }

  if (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN) {
    const model = process.env.CLOUDFLARE_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
    providers.push({
      name: "cloudflare",
      configured: true,
      call: async (thread) => {
        const body = await fetchText(
          `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              max_tokens: 900,
              messages: [
                { role: "system", content: SYSTEM },
                { role: "user", content: `Thread:\n${thread}` },
              ],
            }),
          },
        );
        const data = JSON.parse(body) as { result?: { response?: string } };
        if (!data.result?.response) throw new Error("empty completion");
        return data.result.response;
      },
    });
  }

  return providers;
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

function coerce(raw: string, fallback: Diagnosis): Diagnosis | null {
  try {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed = JSON.parse(raw.slice(start, end + 1)) as Partial<Diagnosis>;
    if (typeof parsed.score !== "number" || !Array.isArray(parsed.touches) || parsed.touches.length !== 3) {
      return null;
    }
    return {
      score: Math.max(0, Math.min(100, Math.round(parsed.score))),
      verdict: String(parsed.verdict || fallback.verdict),
      stallReason: String(parsed.stallReason || fallback.stallReason),
      evidence: Array.isArray(parsed.evidence) && parsed.evidence.length
        ? parsed.evidence.slice(0, 4).map(String)
        : fallback.evidence,
      signals: fallback.signals,
      touches: parsed.touches.map((t, i) => ({
        day: String(t.day || fallback.touches[i].day),
        channel: String(t.channel || "Same thread"),
        message: String(t.message || fallback.touches[i].message),
        why: String(t.why || fallback.touches[i].why),
      })),
      reentryAsset: parsed.reentryAsset?.title
        ? {
            title: String(parsed.reentryAsset.title),
            description: String(parsed.reentryAsset.description || ""),
            outline: Array.isArray(parsed.reentryAsset.outline)
              ? parsed.reentryAsset.outline.slice(0, 5).map(String)
              : fallback.reentryAsset.outline,
          }
        : fallback.reentryAsset,
      objections: Array.isArray(parsed.objections) && parsed.objections.length
        ? parsed.objections.slice(0, 3).map((o) => ({
            objection: String(o.objection || ""),
            reply: String(o.reply || ""),
          }))
        : fallback.objections,
    };
  } catch {
    return null;
  }
}

export async function runDiagnosis(
  thread: string,
): Promise<{ result: Diagnosis; source: "llm" | "deterministic"; provider?: string }> {
  const fallback = deterministicDiagnosis(thread);
  const providers = buildProviders();
  for (const provider of providers) {
    if (breakerOpen(provider.name)) continue;
    try {
      const raw = await provider.call(thread);
      const result = coerce(raw, fallback);
      if (!result) throw new Error("invalid JSON shape");
      recordSuccess(provider.name);
      return { result, source: "llm", provider: provider.name };
    } catch {
      recordFailure(provider.name);
      // try next provider
    }
  }
  return { result: fallback, source: "deterministic" };
}

export function llmConfigured(): boolean {
  return buildProviders().length > 0;
}
