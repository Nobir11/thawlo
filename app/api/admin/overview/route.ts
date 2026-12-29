import { NextResponse } from "next/server";
import { requireOwner, sbGet, getSettings, supabaseConfigured } from "@/lib/admin";
import { llmConfigured } from "@/lib/providers";
import { upstashConfigured } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Profile = { id: string; email: string; display_name: string | null; created_at: string };
type Ent = { id: string; user_id: string | null; email: string; plan: string; status: string; runs_per_month: number; expires_at: string | null; provider: string; created_at: string };
type Revival = { id: string; user_id: string; score: number | null; verdict: string | null; status: string; created_at: string };
type Usage = { user_id: string | null; email: string | null; kind: string; created_at: string };
type Lead = { id: string; email: string; source: string | null; created_at: string };
type Feedback = { id: string; email: string | null; message: string; created_at: string };

function planOf(ent: Ent | undefined): string {
  if (!ent || ent.status !== "active") return "free";
  if (ent.expires_at && new Date(ent.expires_at) < new Date()) return "free";
  if (ent.plan === "trial") return "trial";
  if (ent.plan === "sprint" || (ent.plan === "monthly" && ent.expires_at)) return "sprint";
  if (ent.plan === "monthly") return "monthly";
  if (ent.plan === "founding") return "founding";
  return "free";
}
function dayKey(d: Date) { return d.toISOString().slice(0, 10); }
function last14() {
  const out: string[] = [];
  for (let i = 13; i >= 0; i--) out.push(dayKey(new Date(Date.now() - i * 864e5)));
  return out;
}

export async function GET(req: Request) {
  const owner = await requireOwner(req);
  if (!owner) return NextResponse.json({ error: "Owner only." }, { status: 403 });

  const [profiles, ents, revivals, usage, leads, feedback, settings] = await Promise.all([
    sbGet<Profile>("profiles?select=id,email,display_name,created_at&order=created_at.desc&limit=1000"),
    sbGet<Ent>("entitlements?select=id,user_id,email,plan,status,runs_per_month,expires_at,provider,created_at&order=created_at.desc&limit=1000"),
    sbGet<Revival>("revivals?select=id,user_id,score,verdict,status,created_at&order=created_at.desc&limit=1000"),
    sbGet<Usage>("usage_events?select=user_id,email,kind,created_at&order=created_at.desc&limit=5000"),
    sbGet<Lead>("waitlist?select=id,email,source,created_at&order=created_at.desc&limit=1000"),
    sbGet<Feedback>("feedback?select=id,email,message,created_at&order=created_at.desc&limit=100"),
    getSettings(),
  ]);

  const P = profiles ?? [], E = ents ?? [], R = revivals ?? [], U = usage ?? [], L = leads ?? [];
  const now = Date.now();
  const since = (days: number) => now - days * 864e5;
  const checks = U.filter((u) => u.kind === "diagnosis");

  // Latest active entitlement per email
  const entByEmail = new Map<string, Ent>();
  for (const e of E) {
    const k = e.email.toLowerCase();
    if (!entByEmail.has(k)) entByEmail.set(k, e);
  }
  const usageByUser = new Map<string, { count: number; last: string }>();
  for (const u of checks) {
    const k = (u.email || u.user_id || "").toLowerCase();
    if (!k) continue;
    const cur = usageByUser.get(k) ?? { count: 0, last: u.created_at };
    cur.count++; if (u.created_at > cur.last) cur.last = u.created_at;
    usageByUser.set(k, cur);
  }
  const revivalsByUser = new Map<string, Revival[]>();
  for (const r of R) {
    const arr = revivalsByUser.get(r.user_id) ?? [];
    arr.push(r); revivalsByUser.set(r.user_id, arr);
  }

  const customers = P.map((p) => {
    const ent = entByEmail.get(p.email.toLowerCase());
    const plan = planOf(ent);
    const use = usageByUser.get(p.email.toLowerCase()) ?? usageByUser.get(p.id.toLowerCase());
    return {
      id: p.id, email: p.email, name: p.display_name || "", joined: p.created_at,
      plan, entStatus: ent?.status ?? "none", expiresAt: ent?.expires_at ?? null,
      provider: ent?.provider ?? "", checks: use?.count ?? 0, lastActive: use?.last ?? p.created_at,
      revivals: (revivalsByUser.get(p.id) ?? []).slice(0, 20).map((r) => ({
        id: r.id, score: r.score, verdict: r.verdict, status: r.status, createdAt: r.created_at,
      })),
    };
  });
  // People with entitlement/trial but no profile yet
  const known = new Set(P.map((p) => p.email.toLowerCase()));
  for (const [email, ent] of entByEmail) {
    if (known.has(email)) continue;
    const use = usageByUser.get(email);
    customers.push({
      id: ent.user_id || ent.id, email, name: "", joined: ent.created_at,
      plan: planOf(ent), entStatus: ent.status, expiresAt: ent.expires_at,
      provider: ent.provider, checks: use?.count ?? 0, lastActive: use?.last ?? ent.created_at, revivals: [],
    });
  }

  const counts = { free: 0, trial: 0, sprint: 0, monthly: 0, founding: 0 };
  for (const c of customers) counts[c.plan as keyof typeof counts]++;
  const paid = counts.sprint + counts.monthly + counts.founding;
  const revenueEstimate = counts.founding * 49 + counts.sprint * 29 + counts.monthly * 19;

  const days = last14();
  const signupByDay = days.map((d) => P.filter((p) => dayKey(new Date(p.created_at)) === d).length);
  const checksByDay = days.map((d) => checks.filter((u) => dayKey(new Date(u.created_at)) === d).length);
  const funnel = { draft: 0, sent: 0, replied: 0, closed: 0 };
  for (const r of R) if (r.status in funnel) funnel[r.status as keyof typeof funnel]++;
  const scores = R.map((r) => r.score).filter((s): s is number => typeof s === "number");

  return NextResponse.json({
    overview: {
      signups: P.length, customers: customers.length, trial: counts.trial, paid,
      founding: counts.founding, sprint: counts.sprint, monthly: counts.monthly, free: counts.free,
      revenueEstimate, leads: L.length,
      checksToday: checks.filter((u) => new Date(u.created_at).getTime() >= since(1)).length,
      checksWeek: checks.filter((u) => new Date(u.created_at).getTime() >= since(7)).length,
      checksMonth: checks.filter((u) => new Date(u.created_at).getTime() >= since(30)).length,
      checksTotal: checks.length,
      avgScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      funnel,
      convTrial: customers.length ? Math.round(((counts.trial + paid) / customers.length) * 100) : 0,
      convPaid: counts.trial + paid ? Math.round((paid / (counts.trial + paid)) * 100) : 0,
    },
    charts: { days, signupByDay, checksByDay, plans: counts },
    customers, leads: L, feedback: feedback ?? [], feedbackReady: feedback !== null,
    settings,
    health: {
      supabase: supabaseConfigured() && profiles !== null,
      llm: llmConfigured(), upstash: upstashConfigured,
      turnstile: Boolean(process.env.TURNSTILE_SECRET_KEY),
      gumroad: Boolean(process.env.NEXT_PUBLIC_FOUNDING_URL),
      settingsTable: settings !== null,
    },
  });
}
