import { NextResponse } from "next/server";
import { llmConfigured } from "@/lib/providers";
import { upstashConfigured } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    ok: true,
    llmConfigured: llmConfigured(),
    upstashConfigured,
    turnstileConfigured: Boolean(process.env.TURNSTILE_SECRET_KEY),
    dailyRunCap: Number(process.env.DAILY_RUN_CAP || 500),
  });
}
