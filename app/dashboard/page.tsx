"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { refreshSession, signOut, clearSession } from "@/lib/auth-client";
// Heavy tools load only when their view is first opened (kept mounted after,
// so typed work is never lost). Keeps first dashboard paint fast.
const Demo = dynamic(() => import("@/components/Demo"), { loading: () => <div className="panel demo-panel demo-loading" role="status"><span className="mono">Loading your check…</span><div className="demo-loading-bar" aria-hidden="true"><span /></div></div> });
const ExportTools = dynamic(() => import("@/components/ExportTools"));
const Integrations = dynamic(() => import("@/components/Integrations"));
const Ecosystem = dynamic(() => import("@/components/Ecosystem"));
import { TERMS_VERSION } from "@/lib/terms";

const foundingUrl = process.env.NEXT_PUBLIC_FOUNDING_URL || "mailto:nobir.contact@gmail.com?subject=Thawlo%20founding%20access";

type Revival = {
  id: string; score: number; verdict: string; status: string; created_at: string;
  diagnosis?: { stallReason?: string; touches?: Array<{ day: string; channel?: string; message: string; why?: string }> };
};

type Stage = "silent" | "following" | "replied" | "won" | "lost";
type Client = {
  id: string; name: string; company: string | null; email: string | null; phone: string | null;
  linkedin_url: string | null; social_url: string | null; stage: Stage;
  deal_value: number | string | null; notes: string | null;
  last_contact_at: string | null; next_followup_at: string | null;
  segment?: string | null; next_step?: string | null; meeting_booked?: boolean | null;
  paid_at?: string | null; money_recovered?: number | string | null;
  created_at: string; updated_at: string;
};
type Followup = {
  id: string; client_id: string | null; title: string; message: string | null;
  due_at: string; status: "pending" | "done" | "skipped"; channel: string;
  completed_at: string | null; created_at: string;
};

const STAGES: Array<{ id: Stage; label: string }> = [
  { id: "silent", label: "Silent" },
  { id: "following", label: "Following up" },
  { id: "replied", label: "Replied" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
];
const CHANNELS = ["email", "linkedin", "instagram", "whatsapp", "x", "call", "other"];

const emptyProfile = {
  displayName: "", offer: "", voice: "", niche: "",
  linkedinUrl: "", website: "", instagramUrl: "", xUrl: "", headline: "", goal: "", timezone: "", notifications: "on",
  bookingUrl: "", paymentUrl: "",
};
const emptyClientForm = {
  name: "", company: "", email: "", phone: "", linkedinUrl: "", socialUrl: "",
  stage: "silent" as Stage, dealValue: "", notes: "", lastContactAt: "", nextFollowupAt: "",
  segment: "warm", nextStep: "",
};

function nextStep(r: Revival): string {
  const ageDays = Math.floor((Date.now() - new Date(r.created_at).getTime()) / 864e5);
  if (r.status === "replied") return "They replied. Answer fast, within the hour. Offer one small next step. Book the call.";
  if (r.status === "closed") return "Closed. Let this one go. Put your time into clients with a better chance.";
  if (r.status === "sent") {
    if (ageDays >= 8) return "Day 8: send message 3. Give them an easy way to say no. That gets replies.";
    if (ageDays >= 3) return "Day 3: send message 2 with the helpful note. They can share it with a partner.";
    return "Message 1 is sent. Now wait. Do not send again before day 3.";
  }
  return r.score >= 45
    ? "Good chance. Send message 1 today, in the same chat. Change it into your own words first."
    : "Low chance. Send message 1 once. If still silent, let go. Save your time.";
}

function Bar({ used, total, label }: { used: number; total: number; label: string }) {
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  return (
    <div className="quota-bar">
      <div className="quota-bar-head"><span>{label}</span><b>{used} / {total}</b></div>
      <div className="quota-track"><span style={{ width: `${pct}%` }} className={pct >= 90 ? "hot" : ""} /></div>
    </div>
  );
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Consecutive days with a check, ending today or yesterday (so an evening streak is not lost at midnight). */
function streakDays(revivals: Revival[]): number {
  const days = new Set(revivals.map((r) => dayKey(new Date(r.created_at))));
  const cursor = new Date();
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Checks since Monday of this week (local time). */
function checksThisWeek(revivals: Revival[]): number {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return revivals.filter((r) => new Date(r.created_at) >= monday).length;
}

function money(v: number | string | null | undefined): string {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "";
  return "$" + n.toLocaleString(undefined, { maximumFractionDigits: n % 1 ? 2 : 0 });
}
function fmtDate(iso?: string | null): string {
  return iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
}
function daysBetween(fromIso: string, to = new Date()): number {
  return Math.floor((to.getTime() - new Date(fromIso).getTime()) / 864e5);
}
function dueLabel(iso: string): { text: string; overdue: boolean } {
  const due = new Date(iso);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const dueDay = new Date(due); dueDay.setHours(0, 0, 0, 0);
  const diff = Math.round((dueDay.getTime() - today.getTime()) / 864e5);
  if (diff < 0) return { text: `${-diff} ${diff === -1 ? "day" : "days"} overdue`, overdue: true };
  if (diff === 0) return { text: "Due today", overdue: false };
  if (diff === 1) return { text: "Due tomorrow", overdue: false };
  return { text: `Due ${fmtDate(iso)}`, overdue: false };
}
function dateInputValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function datetimeInputValue(d: Date): string {
  return `${dateInputValue(d.toISOString())}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}
/** Honest starter line when no message was saved — labelled as a suggestion in the UI. */
function suggestedMessage(c: Client): string {
  const first = c.name.trim().split(/\s+/)[0];
  if (c.stage === "replied") return `Hi ${first}, thanks for getting back to me. Want me to send the next step here, or is a short call easier?`;
  if (c.stage === "following") return `Hi ${first}, quick one — should I close this out, or is it still on your list? Either answer is fine.`;
  return `Hi ${first}, noticed we never finished this. I put together one small idea for ${c.company || "you"} — want me to send it here?`;
}

function Ic({d}:{d:string}){return(<svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>);}
const ICONS:Record<string,string>={today:"M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",check:"M12 5v14M5 12h14",clients:"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",followups:"M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6",credits:"M12 2 3 8l9 6 9-6-9-6ZM3 14l9 6 9-6",billing:"M4 2h16v20l-2-1.5L16 22l-2-1.5L12 22l-2-1.5L8 22l-2-1.5L4 22V2ZM8 7h8M8 11h8M8 15h5",tools:"M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",exports:"M12 3v12M6 11l6 6 6-6M4 21h16",profile:"M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",settings:"M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z",bell:"M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10.3 21a2 2 0 0 0 3.4 0",clock:"M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2",pipeline:"M3 17l6-6 4 4 8-8M15 7h6v6",won:"M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3",mail:"M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM22 6l-10 7L2 6",star:"M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21 7 14.2 2 9.3l6.9-1L12 2Z",edit:"M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3Z",chat:"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z",search:"M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3",logout:"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",flame:"M12 22c4 0 7-2.7 7-6.5 0-3-2-5.5-3.5-7C14 6.5 13 4.5 13 2c-3 2-5 4.5-5 7-1-.5-1.8-1.3-2.3-2.5C4.6 8.3 4 10 4 12c0 5 3.6 10 8 10Z",download:"M12 3v12M6 11l6 6 6-6M4 21h16",target:"M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",spark:"M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z",calendar:"M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM16 2v4M8 2v4M3 10h18",shield:"M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10Z",gift:"M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7ZM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7Z",building:"M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M2 21h20M16 9h2a2 2 0 0 1 2 2v10M8 7h2M8 11h2M8 15h2"};
function EmptyState({icon,title,sub,action,onAction}:{icon:string;title:string;sub:string;action?:string;onAction?:()=>void}){
 return(<div className="blank-wrap empty-fade"><div className="blank-head"><span>Item</span><span>Status</span><span>Activity</span><span>Outcome</span></div>
 <div className="fade-rows">{Array.from({length:5},(_,i)=>(<div key={i} className="blank-row" aria-hidden="true"><span/><span/><span/><span/></div>))}</div>
 <div className="ct-empty"><span className="ct-empty-ic"><Ic d={ICONS[icon]||ICONS.check}/></span><b>{title}</b><small>{sub}</small>
 {action&&onAction&&<button type="button" className="btn btn-primary btn-sm" onClick={onAction}>{action}</button>}</div></div>);}
export default function DashboardPage() {
  const [me, setMe] = useState<any>(null);
  const [revivals, setRevivals] = useState<Revival[]>([]);
  const [view,setView]=useState("today"); const [visited,setVisited]=useState<Record<string,boolean>>({today:true}); useEffect(()=>{setVisited(v=>v[view]?v:{...v,[view]:true});},[view]); const [panelOpen,setPanelOpen]=useState(true); const [search,setSearch]=useState(""); const [railWide,setRailWide]=useState(false); const [wsOpen,setWsOpen]=useState(false); const [wsState,setWsState]=useState<any>(null); const [inviteEmail,setInviteEmail]=useState(""); const [inviteRole,setInviteRole]=useState("member"); const [wsName,setWsName]=useState(""); const [wsBusy,setWsBusy]=useState(false);
  const workspaceObj=wsState?.workspaces?.find((w:any)=>w.id===wsState.activeId)||wsState?.workspaces?.[0];
  const workspace=workspaceObj?.name||"My workspace";
  async function wsAction(body:any,okMsg?:string):Promise<boolean>{if(wsBusy)return false;setWsBusy(true);try{const r=await fetch("/api/workspaces",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify(body)}).catch(()=>null);const d=await r?.json().catch(()=>({}));if(r?.ok&&d.workspaces){setWsState(d);if(okMsg)setNotice(okMsg);return true;}setNotice(d?.error||"Workspace could not save. Try again.");return false;}finally{setWsBusy(false);}}
  function createAction(id:string){setView(id);setPanelOpen(true);
    if(id==="followups")setFollowForm(f=>({...f,title:f.title||"Send the next follow-up message",dueAt:f.dueAt||datetimeInputValue(new Date(Date.now()+3*864e5))}));
    const sel:Record<string,string>={check:"#check-tool textarea",clients:"#client-form input",followups:"#followup-title",exports:"#exports-tools button"};
    window.setTimeout(()=>{const el=document.querySelector(sel[id]||"") as HTMLElement|null;el?.scrollIntoView({behavior:"smooth",block:"center"});el?.focus({preventScroll:true});if(!el)window.scrollTo({top:0,behavior:"smooth"});},80);}
  const [clients, setClients] = useState<Client[]>([]);
  const [followups, setFollowups] = useState<Followup[]>([]);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [profile, setProfile] = useState(emptyProfile);
  const [busy, setBusy] = useState(false);
  const [termsOk, setTermsOk] = useState(false);
  const [crmBusy, setCrmBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [token, setToken] = useState("");
  const [copiedTemplate, setCopiedTemplate] = useState<number | null>(null);
  const [clientForm, setClientForm] = useState(emptyClientForm);
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [stageFilter, setStageFilter] = useState<"all" | Stage>("all");
  const [segmentFilter, setSegmentFilter] = useState("all");
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyAdvice, setReplyAdvice] = useState<any>(null); const [clientSort,setClientSort]=useState<"silence"|"value"|"due"|"chance">("silence");
  const [followForm, setFollowForm] = useState({ clientId: "", title: "", message: "", dueAt: "", channel: "email" });
  const [refund, setRefund] = useState({ reason: "", detail: "" });
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [notif, setNotif] = useState(() => typeof window !== "undefined" && localStorage.getItem("thawlo-notif") !== "off");

  const loadCrm = useCallback(async (tok: string) => {
    const res = await fetch("/api/clients", { headers: { Authorization: `Bearer ${tok}` } }).catch(() => null);
    if (!res) return;
    const data = await res.json().catch(() => ({}));
    setClients(data.clients ?? []);
    setFollowups(data.followups ?? []);
    setSetupNeeded(Boolean(data.setupNeeded));
  }, []);

  const load = useCallback(async (tok: string) => {
    const headers = { Authorization: `Bearer ${tok}` };
    const [meRes, revRes, profRes] = await Promise.all([
      fetch("/api/me", { headers }), fetch("/api/revivals", { headers }), fetch("/api/profile", { headers }),
      loadCrm(tok), fetch("/api/workspaces",{headers}).then(r=>r.json()).then(d=>{if(d.workspaces)setWsState(d);}).catch(()=>{}),
    ]);
    if (meRes.status === 401) { clearSession(); window.location.href = "/login"; return; }
    setMe(await meRes.json());
    const rev = await revRes.json().catch(() => ({}));
    setRevivals(rev.revivals ?? []);
    const prof = await profRes.json().catch(() => ({}));
    if (prof.profile) setProfile({ ...emptyProfile, ...prof.profile });
  }, [loadCrm]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".plus-pop,.rail-create")) {   }
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") {   } };
    document.addEventListener("click", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("click", close); document.removeEventListener("keydown", esc); };
  }, []);
  useEffect(() => {
    (async () => {
      const s = await refreshSession();
      if (!s?.access_token) { window.location.href = "/login"; return; }
      setToken(s.access_token);
      setFollowForm((f) => ({ ...f, dueAt: datetimeInputValue(new Date(Date.now() + 864e5)) }));
      await load(s.access_token);
    })();
  }, [load]);

  async function startTrial() {
    if (!me?.user?.email) return;
    if (!termsOk) { setNotice("Please accept the Terms to start your trial."); return; }
    try { await fetch("/api/terms-accept", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ termsAccepted: true, termsVersion: TERMS_VERSION, source: "dashboard-trial" }) }); } catch {}
    setBusy(true);
    try {
      const res = await fetch("/api/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: me.user.email, termsAccepted: termsOk, termsVersion: TERMS_VERSION }) });
      const data = await res.json();
      setNotice(res.ok ? "Your 7-day free trial is on. Bring back 5 clients." : data.error || "Trial could not start.");
      if (res.ok) await load(token);
    } catch { setNotice("Trial could not start. Try again."); }
    finally { setBusy(false); }
  }

  async function setStatus(id: string, status: string) {
    setRevivals((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)));
    await fetch("/api/revivals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id, status }),
    }).catch(() => {});
  }

  async function saveProfile() {
    setBusy(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(profile),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.profile) setProfile({ ...emptyProfile, ...data.profile });
      setNotice(res.ok ? "Saved. Your next messages will sound more like you." : data.error || "Could not save. Try again.");
    } catch { setNotice("Could not save. Try again."); }
    finally { setBusy(false); }
  }

  /** CRM write helper: returns parsed body on success, shows the server's honest error otherwise. */
  async function crmWrite(path: string, method: string, body?: unknown): Promise<any | null> {
    setCrmBusy(true);
    try {
      const res = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(data.error || "Could not save. Try again.");
        if (data.setupNeeded) setSetupNeeded(true);
        return null;
      }
      await loadCrm(token);
      return data;
    } catch {
      setNotice("Could not save. Check your connection and try again.");
      return null;
    } finally { setCrmBusy(false); }
  }

  async function saveClient() {
    const payload = {
      ...clientForm,
      dealValue: clientForm.dealValue === "" ? null : Number(clientForm.dealValue),
      lastContactAt: clientForm.lastContactAt || null,
      nextFollowupAt: clientForm.nextFollowupAt || null,
    };
    const data = editingClientId
      ? await crmWrite("/api/clients", "PATCH", { id: editingClientId, ...payload })
      : await crmWrite("/api/clients", "POST", payload);
    if (data) {
      setNotice(editingClientId ? "Client updated." : `${clientForm.name} added to your list.`);
      setClientForm(emptyClientForm);
      setEditingClientId(null);
    }
  }

  function editClient(c: Client) {
    setEditingClientId(c.id);
    setClientForm({
      name: c.name, company: c.company ?? "", email: c.email ?? "", phone: c.phone ?? "",
      linkedinUrl: c.linkedin_url ?? "", socialUrl: c.social_url ?? "", stage: c.stage,
      dealValue: c.deal_value === null ? "" : String(c.deal_value), notes: c.notes ?? "",
      lastContactAt: dateInputValue(c.last_contact_at), nextFollowupAt: dateInputValue(c.next_followup_at),
      segment: c.segment || "warm", nextStep: c.next_step || "",
    });
    document.getElementById("client-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function deleteClient(c: Client) {
    if (!window.confirm(`Delete ${c.name} and their follow-ups? This cannot be undone.`)) return;
    if (await crmWrite(`/api/clients?id=${c.id}`, "DELETE")) setNotice(`${c.name} deleted.`);
  }

  async function setClientStage(c: Client, stage: Stage) {
    setClients((cs) => cs.map((x) => (x.id === c.id ? { ...x, stage } : x)));
    await crmWrite("/api/clients", "PATCH", { id: c.id, stage });
  }

  async function saveFollowup() {
    const data = await crmWrite("/api/followups", "POST", {
      clientId: followForm.clientId || null,
      title: followForm.title,
      message: followForm.message,
      dueAt: followForm.dueAt ? new Date(followForm.dueAt).toISOString() : new Date().toISOString(),
      channel: followForm.channel,
    });
    if (data) {
      setNotice("Follow-up set. It will show in your Today plan when it is due.");
      setFollowForm({ clientId: "", title: "", message: "", dueAt: datetimeInputValue(new Date(Date.now() + 864e5)), channel: "email" });
    }
  }


  // Revival sequence: research cadence Day 3 / 7 / 14 / 21 breakup. Each touch adds a new reason, tiny ask.
  async function createSequence(c: Client) {
    const first=c.name.trim().split(/\s+/)[0];
    const steps=[
      {d:3,t:`Touch 1 · easy reply for ${c.name}`,m:`Hi ${first}, quick one so you do not have to write much. Which is closest? A) still interested, B) timing is bad, C) close it out. One letter is fine.`},
      {d:7,t:`Touch 2 · helpful note for ${c.name}`,m:`Hi ${first}, I made one small helpful note for ${c.company||"you"} based on what we discussed. Want me to send it here? No pitch, just the useful part.`},
      {d:14,t:`Touch 3 · smaller next step for ${c.name}`,m:`Hi ${first}, maybe the full thing felt like too much. We can start with one small piece first and decide after. Want the small version?`},
      {d:21,t:`Touch 4 · close the file for ${c.name}`,m:`Hi ${first}, I will close this out on my side so I stop bothering you. If timing changes, just reply here and we pick it up. All good either way.`},
    ];
    for(const st of steps){
      const ok=await crmWrite("/api/followups","POST",{clientId:c.id,title:st.t,message:st.m,dueAt:new Date(Date.now()+st.d*864e5).toISOString(),channel:"email"});
      if(!ok) return;
    }
    await crmWrite("/api/clients","PATCH",{id:c.id,stage:"following",nextFollowupAt:new Date(Date.now()+3*864e5).toISOString().slice(0,10)});
    setNotice(`4-touch revival plan set for ${c.name}: Day 3, 7, 14, then a kind close on Day 21. Stop the moment they reply.`);
    setView("followups");
  }
  function easyMessages(c: Client){
    const first=c.name.trim().split(/\s+/)[0];
    return [
      ["Easy reply",`Hi ${first}, which is closest? A) still interested B) bad timing C) close it. One letter is enough.`],
      ["Helpful note",`Hi ${first}, I put one useful idea together for ${c.company||"you"}. Want me to send it here?`],
      ["Smaller step",`Hi ${first}, want to start smaller first, then decide on the rest after?`],
      ["Close file",`Hi ${first}, should I close this out? Either answer is completely fine.`],
    ] as const;
  }
  async function setFollowupStatus(f: Followup, status: Followup["status"]) {
    if (await crmWrite("/api/followups", "PATCH", { id: f.id, status })) {
      setNotice(status === "done" ? "Done. Nice — that is how replies happen." : status === "skipped" ? "Skipped. No guilt, move to the next one." : "Back on your list.");
    }
  }

  async function deleteFollowup(f: Followup) {
    if (!window.confirm(`Delete follow-up “${f.title}”?`)) return;
    if (await crmWrite(`/api/followups?id=${f.id}`, "DELETE")) setNotice("Follow-up deleted.");
  }

  async function accountAction(body: any) {
    setBusy(true);
    try {
      const res = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      setNotice(data.message || data.error || "Done.");
      if (res.ok && body.action === "delete-data") await load(token);
    } catch { setNotice("Could not do that. Try again."); }
    finally { setBusy(false); }
  }
  async function downloadInvoice(b: any) {
    try {
      const res = await fetch(`/api/billing/invoice?sale=${encodeURIComponent(b.saleId)}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) { setNotice("Invoice could not be made. Try again."); return; }
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `thawlo-invoice-${b.invoiceNo || "receipt"}.pdf`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setNotice("Your invoice downloaded. It stays here, download it any time.");
    } catch { setNotice("Invoice could not be made. Try again."); }
  }
  function downloadBillingCsv() {
    const rows = [["type","plan_or_event","status_or_detail","amount","date","invoice_no","sale_id"],
      ...(me.billing ?? []).map((b: any) => ["invoice", b.plan, b.cancelledAt && b.status === "active" ? "cancelled-ends-at-period-end" : b.status, b.amount, b.createdAt, b.invoiceNo, b.saleId]),
      ...(me.billingActivity ?? []).map((e: any) => ["activity", e.event, e.detail, e.amount, e.at, "", e.saleId])];
    const csv = rows.map((r: any[]) => r.map((c: any) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "thawlo-billing-history.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function logout() { await signOut(); try{Object.keys(localStorage).filter(k=>k.startsWith("thawlo")).forEach(k=>localStorage.removeItem(k));sessionStorage.clear();}catch{} window.location.replace("/login"); }

  if (!me) return <main className="app-shell" aria-busy="true"><div className="skeleton-rail" /><section className="app-body"><div className="skeleton skeleton-title" /><div className="skeleton-grid"><div className="skeleton skeleton-card" /><div className="skeleton skeleton-card" /><div className="skeleton skeleton-card" /><div className="skeleton skeleton-card" /></div><div className="skeleton skeleton-wide" /></section></main>;

  const q = me.quota;
  const plan = me.entitlement?.plan;
  const fmt = (iso?: string | null) => iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const streak = streakDays(revivals);
  const weekChecks = checksThisWeek(revivals);
  const sentCount = revivals.filter((r) => r.status === "sent" || r.status === "replied").length;
  const repliedCount = revivals.filter((r) => r.status === "replied").length;
  const replyRate = sentCount > 0 ? Math.round((repliedCount / sentCount) * 100) : null;
  const templates: Array<{ day: string; message: string; verdict: string }> = [];
  const seenMessages = new Set<string>();
  for (const r of revivals) {
    for (const t of r.diagnosis?.touches ?? []) {
      const message = (t.message || "").trim();
      if (!message || seenMessages.has(message)) continue;
      seenMessages.add(message);
      templates.push({ day: t.day || "Message", message, verdict: r.verdict });
    }
  }
  async function copyTemplate(message: string, index: number) {
    try {
      await navigator.clipboard.writeText(message);
      setCopiedTemplate(index);
      setTimeout(() => setCopiedTemplate(null), 1600);
    } catch { /* clipboard unavailable */ }
  }
  async function copyText(text: string) {
    try { await navigator.clipboard.writeText(text); setNotice("Message copied. Paste it in the same chat, in your own words."); }
    catch { /* clipboard unavailable */ }
  }

  const bookingLink = profile.bookingUrl ? (/^https?:\/\//.test(profile.bookingUrl) ? profile.bookingUrl : `https://${profile.bookingUrl}`) : "";
  const paymentLink = profile.paymentUrl ? (/^https?:\/\//.test(profile.paymentUrl) ? profile.paymentUrl : `https://${profile.paymentUrl}`) : "";
  function composeUrl(kind: "gmail" | "outlook", to: string | null, subject: string, body: string): string {
    const su = encodeURIComponent(subject), bo = encodeURIComponent(body), em = encodeURIComponent(to || "");
    return kind === "gmail"
      ? `https://mail.google.com/mail/?view=cm&fs=1&to=${em}&su=${su}&body=${bo}`
      : `https://outlook.office.com/mail/deeplink/compose?to=${em}&subject=${su}&body=${bo}`;
  }
  function packMessages(kind: "proposal" | "testimonial" | "referral", c: Client): Array<[string, string]> {
    const first = c.name.trim().split(/\s+/)[0];
    if (kind === "proposal") return [
      ["Proposal Day 3", `Hi ${first}, quick check on the proposal I sent. Which part should I make clearer: the work, the price, or the start date? One word is enough.`],
      ["Proposal Day 7", `Hi ${first}, I kept the proposal short on purpose. We can also start with the smallest piece first, then decide on the rest.${paymentLink ? ` Start link: ${paymentLink}` : ""}`],
      ["Proposal Day 14", `Hi ${first}, should I keep this open for you, or close it out for now? Either answer is completely fine.${bookingLink ? ` Pick any time here: ${bookingLink}` : ""}`],
    ];
    if (kind === "testimonial") return [
      ["Testimonial ask", `Hi ${first}, glad we got this done together. Would you be open to 2-3 lines I can show future clients? Your words, I will not change them.`],
      ["Easy version", `Hi ${first}, to make it easy: what was the problem before, and what changed after? Reply in your own words, short is perfect.`],
    ];
    return [
      ["Referral ask", `Hi ${first}, quick one. Do you know one person with the same problem you had before we worked together? Happy to give them the same small first step, no pressure.`],
      ["Intro helper", `Hi ${first}, if someone comes to mind, this line is enough to forward: "They helped us, worth a short chat." I will take it from there.`],
    ];
  }
  async function snoozeFollowup(f: Followup, days: number) {
    if (await crmWrite("/api/followups", "PATCH", { id: f.id, dueAt: new Date(Date.now() + days * 864e5).toISOString() })) {
      setNotice(`Snoozed ${days} ${days === 1 ? "day" : "days"}. It will come back in your due queue.`);
    }
  }
  async function analyzeReply(c: Client) {
    const r = await fetch("/api/ecosystem", { method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "reply-mode", reply: replyText, clientName: c.name }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok && d.advice) setReplyAdvice(d.advice);
    else setNotice(d?.error || "Could not read that reply. Try again.");
  }

  // ---- Today plan, progress, drop list, activity (all from your own data) ----
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const endToday = new Date(); endToday.setHours(23, 59, 59, 999);
  const dueFollowups = followups
    .filter((f) => f.status === "pending" && new Date(f.due_at) <= endToday)
    .sort((a, b) => +new Date(a.due_at) - +new Date(b.due_at));
  const clientsWithDueFollowup = new Set(dueFollowups.map((f) => f.client_id).filter(Boolean));
  const dueClients = clients.filter((c) =>
    (c.stage === "silent" || c.stage === "following" || c.stage === "replied") &&
    c.next_followup_at && new Date(c.next_followup_at) <= endToday &&
    !clientsWithDueFollowup.has(c.id));

  type PlanItem = { key: string; who: string; title: string; message: string; suggested: boolean; why: string; overdue: boolean; followup?: Followup; client?: Client };
  const planItems: PlanItem[] = [
    ...dueFollowups.map((f): PlanItem => {
      const c = f.client_id ? clientById.get(f.client_id) : undefined;
      const d = dueLabel(f.due_at);
      return {
        key: `f-${f.id}`, who: c ? c.name : "General", title: f.title,
        message: f.message || (c ? suggestedMessage(c) : ""), suggested: !f.message && Boolean(c),
        why: `${d.text} · via ${f.channel}${c?.deal_value ? ` · ${money(c.deal_value)} deal` : ""}${c?.last_contact_at ? ` · last contact ${daysBetween(c.last_contact_at)} days ago` : ""}`,
        overdue: d.overdue, followup: f, client: c,
      };
    }),
    ...dueClients.map((c): PlanItem => {
      const d = dueLabel(c.next_followup_at as string);
      return {
        key: `c-${c.id}`, who: c.name, title: `Follow up with ${c.name}`,
        message: suggestedMessage(c), suggested: true,
        why: `${d.text} · stage: ${STAGES.find((s) => s.id === c.stage)?.label}${c.deal_value ? ` · ${money(c.deal_value)} deal` : ""}${c.last_contact_at ? ` · last contact ${daysBetween(c.last_contact_at)} days ago` : " · no contact logged yet"}`,
        overdue: d.overdue, client: c,
      };
    }),
  ].slice(0, 8);

  const activeClients = clients.filter((c) => c.stage !== "won" && c.stage !== "lost");
  const pipelineValue = activeClients.reduce((sum, c) => sum + (Number(c.deal_value) || 0), 0);
  const wonClients = clients.filter((c) => c.stage === "won");
  const wonValue = wonClients.reduce((sum, c) => sum + (Number(c.deal_value) || 0), 0);
  const dueTodayCount = dueFollowups.length + dueClients.length;

  type DropItem = { key: string; who: string; reason: string; client?: Client; revival?: Revival };
  const dropItems: DropItem[] = [
    ...clients.filter((c) => c.stage === "lost").map((c): DropItem => ({
      key: `lost-${c.id}`, who: c.name, reason: "Marked lost. Delete to clean your list, or move the stage back if things changed.", client: c,
    })),
    ...clients.filter((c) => c.stage === "silent" &&
      daysBetween(c.last_contact_at || c.created_at) >= 45).map((c): DropItem => ({
      key: `stale-${c.id}`, who: c.name,
      reason: `Silent for ${daysBetween(c.last_contact_at || c.created_at)} days with no reply logged. One last message, then let go.`, client: c,
    })),
    ...revivals.filter((r) => r.score < 30 && (r.status === "draft" || r.status === "sent")).map((r): DropItem => ({
      key: `rev-${r.id}`, who: r.verdict, reason: `Thaw score ${r.score} — low chance. Send once if you have not, then close it and save your time.`, revival: r,
    })),
  ].slice(0, 6);

  type Activity = { key: string; at: string; label: string; text: string };
  const activity: Activity[] = [
    ...revivals.map((r): Activity => ({
      key: `a-rev-${r.id}`, at: r.created_at, label: "Checked",
      text: `Silent client checked · score ${r.score} · ${r.verdict} · ${r.status}`,
    })),
    ...clients.map((c): Activity => ({
      key: `a-cli-${c.id}`, at: c.created_at, label: "Client",
      text: `Added ${c.name}${c.company ? ` (${c.company})` : ""} · stage ${c.stage}${c.deal_value ? ` · ${money(c.deal_value)}` : ""}`,
    })),
    ...clients.filter((c) => (c.stage === "won" || c.stage === "lost") && c.updated_at !== c.created_at)
      .map((c): Activity => ({
        key: `a-stage-${c.id}`, at: c.updated_at, label: c.stage === "won" ? "Won" : "Lost",
        text: `${c.name} marked ${c.stage}${c.deal_value ? ` · ${money(c.deal_value)}` : ""}`,
      })),
    ...followups.map((f): Activity => ({
      key: `a-fu-${f.id}`, at: f.created_at, label: "Follow-up",
      text: `Set “${f.title}”${f.client_id && clientById.get(f.client_id) ? ` for ${clientById.get(f.client_id)!.name}` : ""} · due ${fmtDate(f.due_at)}`,
    })),
    ...followups.filter((f) => f.completed_at).map((f): Activity => ({
      key: `a-fud-${f.id}`, at: f.completed_at as string, label: f.status === "done" ? "Done" : "Skipped",
      text: `Follow-up ${f.status}: “${f.title}”`,
    })),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 25);

  const silenceDays=(c:Client)=>c.last_contact_at?Math.max(0,Math.floor((Date.now()-+new Date(c.last_contact_at))/864e5)):null;
  const replyChance=(c:Client)=>{if(c.stage==="won")return 100;if(c.stage==="replied")return 80;if(c.stage==="lost")return 5;const d=silenceDays(c);let v=d===null?45:d<=3?68:d<=7?58:d<=14?48:d<=30?36:24;if(c.stage==="following")v+=8;if(Number(c.deal_value)>0)v+=4;return Math.min(92,v);};
  const shownClients = (stageFilter === "all" ? clients : clients.filter((c) => c.stage === stageFilter))
    .filter((c) => segmentFilter === "all" || (c.segment || "warm") === segmentFilter).filter(c=>!search || (c.name+" "+(c.company||"")+" "+(c.email||"")).toLowerCase().includes(search.toLowerCase()))
    .slice().sort((a,b)=>clientSort==="value"?Number(b.deal_value||0)-Number(a.deal_value||0):clientSort==="chance"?replyChance(b)-replyChance(a):clientSort==="due"?(a.next_followup_at?+new Date(a.next_followup_at):Infinity)-(b.next_followup_at?+new Date(b.next_followup_at):Infinity):(silenceDays(b)??-1)-(silenceDays(a)??-1));
  const openAddClient=()=>{setView("clients");setPanelOpen(true);setTimeout(()=>{document.getElementById("client-form")?.scrollIntoView({behavior:"smooth",block:"start"});document.querySelector<HTMLInputElement>("#client-form input")?.focus();},80);};
  const stageChips=(<div className="stage-chips" role="group" aria-label="Client stages">{STAGES.map(st=>{const n=clients.filter(c=>c.stage===st.id).length;return(<button key={st.id} type="button" className={`stage-chip sc-${st.id}`+(stageFilter===st.id?" sc-on":"")} onClick={()=>{setStageFilter(stageFilter===st.id?"all":st.id);setView("clients");}}><i/>{st.id==="following"?"Follow-up":st.label}<b>{n}</b></button>);})}</div>);
  const clientTable=(rows:Client[])=>(<div className={`client-table-wrap${rows.length===0?" empty-fade":""}`}><div className="ct-head"><span>Client</span><span>Silent days</span><span>Status</span><span>Last activity</span><span>Reply chance</span></div>{rows.length===0?(<><div className="fade-rows">{Array.from({length:6},(_,i)=>(<div key={i} className="ct-row ct-skeleton" aria-hidden="true"><span/><span/><span/><span/><span/></div>))}</div><div className="ct-empty"><span className="ct-empty-ic"><Ic d={ICONS.clients}/></span><b>No clients yet</b><small>Add a silent client and Thawlo will track who to bring back.</small><button type="button" className="btn btn-primary btn-sm" onClick={openAddClient}>+ Add client</button></div></>):rows.slice(0,12).map(c=>(<button key={c.id} type="button" className="ct-row" onClick={()=>{setStageFilter(c.stage);setView("clients");}}><span className="ct-name"><i>{c.name.slice(0,1).toUpperCase()}</i><span><b>{c.name}</b>{c.company&&<small>{c.company}</small>}</span></span><span>{silenceDays(c)===null?"—":silenceDays(c)+"d"}</span><span><em className={`status-chip stage-${c.stage}`}>{c.stage==="following"?"Follow-up":STAGES.find(x=>x.id===c.stage)?.label}</em></span><span>{c.last_contact_at?fmtDate(c.last_contact_at):"—"}</span><span className="ct-chance">{replyChance(c)}%</span></button>))}</div>);
  const pendingFollowups = followups.filter((f) => f.status === "pending")
    .sort((a, b) => +new Date(a.due_at) - +new Date(b.due_at));
  const finishedFollowups = followups.filter((f) => f.status !== "pending")
    .sort((a, b) => +new Date(b.completed_at || b.created_at) - +new Date(a.completed_at || a.created_at)).slice(0, 10);
  const rawName = (profile.displayName || me.user.email.split("@")[0]).trim(); const firstName = (rawName.split(/\s+/)[0].split(/[._-]/)[0] || "there").replace(/^./, (c: string) => c.toUpperCase());

  const NAV=[["today","Today"],["check","New check"],["clients","Clients"],["followups","Follow-ups"],["credits","Credits"],["billing","Billing"],["tools","Integrations"],["exports","Exports"],["profile","Profile"],["settings","Settings"]] as const;
  const viewTitle=NAV.find(n=>n[0]===view)?.[1]||"Today";
  return (
    <main className="app-shell">
      <nav className={"icon-rail"+(railWide?" rail-wide":"")} aria-label="Thawlo">
        <button type="button" className="rail-toggle" aria-label={railWide?"Minimize sidebar":"Open sidebar with names"} aria-expanded={railWide} title={railWide?"Minimize":"Open menu"} onClick={()=>{setRailWide(!railWide);}}><svg className={"rail-toggle-ic"+(railWide?" is-open":"")} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9.5 4v16"/><path className="rail-toggle-arrow" d="m14.5 9.5 2.5 2.5-2.5 2.5"/></svg>{railWide&&<span>Minimize</span>}</button>
<div className="rail-icons">{NAV.map(([id,label])=>(<button key={id} type="button" title={label} aria-label={label} className={view===id?"rail-on":""} onClick={()=>{setView(id);setPanelOpen(true);}}><Ic d={ICONS[id]}/><span className="rail-label">{label}</span></button>))}</div>
        <div className="rail-bottom">
          <button type="button" className={"rail-avatar"+(view==="profile"?" rail-avatar-on":"")} aria-label="Open profile" title="Profile" onClick={()=>{setView("profile");setPanelOpen(true);window.scrollTo({top:0,behavior:"smooth"});}}><span className="rail-avatar-letter">{firstName.slice(0,1)}</span><span className="rail-label">Profile</span></button>
          <button type="button" className="rail-logout2" aria-label="Log out" title="Log out" onClick={logout}><Ic d={ICONS.logout}/><span className="rail-label">Log out</span></button>
        </div>
      </nav>
      <section className={"app-body"+(panelOpen?"":" panel-closed")}>
        <div className="app-topbar">
          <h1 className="app-title">{view==="today"?"Thawlo":viewTitle}</h1>
          <label className="app-search"><Ic d={ICONS.search}/><input value={search} aria-label="Search clients" onChange={e=>{setSearch(e.target.value);if(e.target.value.trim())setView("clients");}} placeholder="Search clients…" onKeyDown={e=>{if(e.key==="Enter")setView("clients");if(e.key==="Escape")setSearch("");}} />{search&&<button type="button" className="search-clear" aria-label="Clear search" onClick={()=>setSearch("")} aria-hidden="true">×</button>}</label>
          <button type="button" className="credits-pill" title="Open credits" onClick={()=>setView("credits")}>Credits: {me.credits?.balance ?? q.remainingPeriod}</button>
          <a className="btn btn-primary btn-pill" href={foundingUrl}>{plan&&plan!=="trial"?"Founding":"Get all features"}</a>
        </div>
        {view==="today"&&(<div className="today-hero">
          <div className="today-hero-main"><h2>{greeting()}, {firstName}</h2>
          <div className="hero-chips">
            <span className="hchip">{plan==="founding"?"Founding":plan==="monthly"?"Monthly":"7-day trial"}{me.entitlement?.expiresAt?` · ${fmt(me.entitlement.expiresAt)}`:""}</span>
            <span className="hchip">◆ {me.credits?.balance ?? q.remainingPeriod} credits</span>
            {streak>0&&<span className="hchip">{streak}-day streak</span>}
            {replyRate!==null&&<span className="hchip">{replyRate}% reply rate</span>}
          </div></div>
          <button type="button" className="hero-cta" onClick={()=>setView("check")}><span className="hero-cta-ic"><Ic d={ICONS.check}/></span><b>Check silent client</b><small>40 seconds</small></button>
        </div>)}
<div className="dash-layout"><aside className="dash-side" aria-label="Section options"><div className="side-head side-head-min"><button type="button" aria-label="Minimize this panel" title="Minimize panel" onClick={()=>setPanelOpen(false)}><svg className="side-min-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg></button></div>
<p className="side-sub">{viewTitle}</p>{view==="clients"?(<>
{([["silence","Silent longest","clock"],["chance","Best reply chance","pipeline"],["value","Highest value","credits"],["due","Follow-up due first","followups"]] as const).map(([id,label,ic])=>(<button key={id} type="button" className={clientSort===id?"side-on":""} onClick={()=>setClientSort(id)}><span className="side-ic"><Ic d={ICONS[ic]}/></span>{label}</button>))}
<button type="button" onClick={openAddClient}><span className="side-ic"><Ic d={ICONS.clients}/></span>Add client</button>
<button type="button" onClick={()=>setView("check")}><span className="side-ic"><Ic d={ICONS.check}/></span>Check a thread</button>
</>):({
today:[["check","Check silent client"],["clients","Best next client"],["followups","Due follow-ups"],["clients","Money at stake"],["exports","Weekly report"]],
check:[["check","New check"],["check","Saved messages"],["clients","Add as client"],["followups","4-touch plan"],["clients","Easy-reply messages"]],
clients:[["clients","All clients"],["clients","Silent longest"],["clients","Best reply chance"],["clients","Highest value"],["check","Check a thread"],["exports","Export list"]],
followups:[["followups","Due today"],["followups","Overdue first"],["followups","4-touch plans"],["clients","Start a plan"],["today","Today plan"]],
credits:[["credits","Balance"],["credits","Use history"],["billing","Billing"],["check","Use a credit"],["billing","Founding $49"]],
billing:[["billing","Invoices"],["billing","Billing activity"],["billing","Download CSV"],["credits","Credits"],["settings","Refund help"]],
tools:[["tools","Google Sheets"],["tools","Google Docs"],["tools","Drive backup"],["exports","Exports"],["settings","Settings"]],
exports:[["exports","Download clients"],["exports","Download report"],["tools","Google tools"],["clients","Clients"],["billing","Billing CSV"]],
profile:[["profile","Name and voice"],["profile","Headline and goal"],["profile","Offer and price"],["settings","Account settings"],["billing","Plan and billing"]],
settings:[["settings","Account"],["settings","Workspace and team"],["settings","Reminders"],["profile","Profile"],["billing","Billing"],["tools","Integrations"]],
} as Record<string,[string,string][]>)[view].map(([id,label])=>(<button key={label} type="button" className={view===id?"side-on":""} onClick={()=>setView(id as typeof view)}><span className="side-ic"><Ic d={ICONS[id]}/></span>{label}</button>))}</aside><div className="dash-main">

        {view==="today"&&(<>{(()=>{const best=clients.filter(c=>c.stage==="silent"||c.stage==="following").slice().sort((a,b)=>(replyChance(b)*(1+Number(b.deal_value||0)/1000))-(replyChance(a)*(1+Number(a.deal_value||0)/1000)))[0];
return(<div className="priority-strip">
<button type="button" onClick={()=>best?setView("clients"):openAddClient()}><span className="vc-icon vc-rose"><Ic d={ICONS.target}/></span><b>{best?best.name:"No client yet"}</b><small>Best next client{best?` · ${replyChance(best)}% reply chance`:" · add one"}</small></button>
<button type="button" onClick={()=>setView("clients")}><span className="vc-icon vc-amber"><Ic d={ICONS.credits}/></span><b>{money(pipelineValue)||"$0"}</b><small>Money at stake</small></button>
<button type="button" onClick={()=>setView("followups")}><span className="vc-icon vc-indigo"><Ic d={ICONS.calendar}/></span><b>{dueTodayCount}</b><small>Due today</small></button>
<button type="button" onClick={()=>setView("check")}><span className="vc-icon vc-teal"><Ic d={ICONS.spark}/></span><b>{revivals.length}</b><small>Checks done</small></button>
</div>);})()}{stageChips}<div className="ct-toolbar"><b>Silent clients</b><button type="button" className="btn btn-primary btn-sm" onClick={openAddClient}>+ Add client</button></div>{clientTable(clients)}
<h2 className="dash-h2">Due today</h2>
{planItems.length === 0 ? <EmptyState icon="followups" title="Nothing due today" sub="Every client with a next step and date shows here when it is due. No date, no reminder, so set one for each client." action="Add a client" onAction={openAddClient} /> : (
<div className="plan-list">{planItems.map((item) => (
  <article className={`plan-card${item.overdue ? " overdue" : ""}`} key={item.key}>
    <div className="plan-head"><b>{item.who}</b><span className={`status-chip${item.overdue ? " st-overdue" : ""}`}>{item.overdue ? "Overdue" : "Due today"}</span></div>
    <p className="next-step">{item.title} · {item.why}</p>
    {item.message && <p className="revival-touch">“{item.message}”{item.suggested ? " (suggestion, make it yours)" : ""}</p>}
    <div className="crm-actions">
      {item.message && <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyText(item.message)}>Copy message</button>}
      {item.message && item.client?.email && <a className="btn btn-ghost btn-sm" href={composeUrl("gmail", item.client.email, "Quick one", item.message)} target="_blank" rel="noreferrer">Open in Gmail ↗</a>}
      {item.message && item.client?.email && <a className="btn btn-ghost btn-sm" href={composeUrl("outlook", item.client.email, "Quick one", item.message)} target="_blank" rel="noreferrer">Open in Outlook ↗</a>}
      {item.followup && <button type="button" className="btn btn-primary btn-sm" disabled={crmBusy} onClick={() => setFollowupStatus(item.followup as Followup, "done")}>Done, sent</button>}
      {item.followup && <button type="button" className="btn btn-ghost btn-sm" disabled={crmBusy} onClick={() => snoozeFollowup(item.followup as Followup, 1)}>Snooze 1 day</button>}
      {item.followup && <button type="button" className="btn btn-ghost btn-sm" disabled={crmBusy} onClick={() => snoozeFollowup(item.followup as Followup, 3)}>Snooze 3 days</button>}
      {item.client && !item.followup && <button type="button" className="btn btn-primary btn-sm" disabled={crmBusy} onClick={() => createSequence(item.client as Client)}>Start 4-touch plan</button>}
    </div>
  </article>))}</div>)}
{clients.filter((c) => (c.stage === "silent" || c.stage === "following") && !c.next_followup_at && !followups.some((f) => f.client_id === c.id && f.status === "pending")).length > 0 && (
<p className="auth-notice" role="status">{clients.filter((c) => (c.stage === "silent" || c.stage === "following") && !c.next_followup_at && !followups.some((f) => f.client_id === c.id && f.status === "pending")).length} client(s) have no next step date. They will never remind you. Open Clients and set a follow-up date for each one.</p>)}
<h2 className="dash-h2">Your numbers</h2>
{clients.length === 0 ? <EmptyState icon="pipeline" title="No numbers yet" sub="Add clients and mark replies, meetings and wins. Your real funnel and money recovered show here, nothing invented." /> : (
<div className="visual-row">
  <div className="visual-card"><span className="vc-icon vc-rose"><Ic d={ICONS.clients}/></span><b>{clients.filter((c) => c.stage === "silent").length}</b><small>Silent</small></div>
  <div className="visual-card"><span className="vc-icon vc-indigo"><Ic d={ICONS.followups}/></span><b>{clients.filter((c) => c.stage === "following").length}</b><small>Following up</small></div>
  <div className="visual-card"><span className="vc-icon vc-teal"><Ic d={ICONS.chat}/></span><b>{clients.filter((c) => c.stage === "replied").length}</b><small>Replied</small></div>
  <div className="visual-card"><span className="vc-icon vc-teal"><Ic d={ICONS.calendar}/></span><b>{clients.filter((c) => c.meeting_booked).length}</b><small>Meetings booked</small></div>
  <div className="visual-card"><span className="vc-icon vc-amber"><Ic d={ICONS.won}/></span><b>{wonClients.length}</b><small>Won</small></div>
  <div className="visual-card"><span className="vc-icon vc-amber"><Ic d={ICONS.credits}/></span><b>{money(pipelineValue) || "$0"}</b><small>Money at stake</small></div>
  <div className="visual-card"><span className="vc-icon vc-teal"><Ic d={ICONS.credits}/></span><b>{money(clients.reduce((sum, c) => sum + (Number(c.money_recovered) || (c.paid_at ? Number(c.deal_value) || 0 : 0)), 0)) || "$0"}</b><small>Money recovered (you marked paid)</small></div>
</div>)}
</>)}
{notice && <p className="auth-notice" role="status">{notice}</p>}

        {setupNeeded && (
          <div className="dash-card setup-card">
            <span className="mono">One setup step left</span>
            <p>Your client list and follow-ups need one database update before they can save.
              Run <code>supabase/migrations/20261230000006_crm.sql</code> in the Supabase SQL editor
              for this project, then refresh this page. Everything else here already works,
              and your profile links are saved safely in the meantime.</p>
          </div>
        )}

        <div hidden={view!=="clients"}><h2 className="dash-h2" id="clients">Silent clients</h2><p className="dash-sub">Sorted to bring replies and payment back. Pick a view on the left, then check the thread or set the follow-up.</p>{stageChips}
<div className="stage-chips" role="group" aria-label="Client lists">{([["all","All lists"],["warm","Warm silent"],["past","Past clients"],["proposal","Proposal sent"]] as const).map(([id,label])=>(
<button key={id} type="button" className={"stage-chip"+(segmentFilter===id?" sc-on":"")} onClick={()=>setSegmentFilter(id)}>{label}<b>{id==="all"?clients.length:clients.filter(c=>(c.segment||"warm")===id).length}</b></button>))}</div>
        <div className="dash-card crm-form-card" id="client-form">
          <span className="mono">{editingClientId ? "Edit client" : "Add a client"}</span>
          <div className="crm-form">
            <label>Name *
              <input value={clientForm.name} maxLength={120} placeholder="Sarah Ahmed"
                onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })} /></label>
            <label>Company
              <input value={clientForm.company} maxLength={160} placeholder="Bright Coaching"
                onChange={(e) => setClientForm({ ...clientForm, company: e.target.value })} /></label>
            <label>Email
              <input type="email" value={clientForm.email} maxLength={200} placeholder="sarah@company.com"
                onChange={(e) => setClientForm({ ...clientForm, email: e.target.value })} /></label>
            <label>Phone
              <input value={clientForm.phone} maxLength={40} placeholder="+880…"
                onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })} /></label>
            <label>LinkedIn link
              <input value={clientForm.linkedinUrl} maxLength={500} placeholder="linkedin.com/in/…"
                onChange={(e) => setClientForm({ ...clientForm, linkedinUrl: e.target.value })} /></label>
            <label>Other social link
              <input value={clientForm.socialUrl} maxLength={500} placeholder="instagram.com/…"
                onChange={(e) => setClientForm({ ...clientForm, socialUrl: e.target.value })} /></label>
            <label>Stage
              <select value={clientForm.stage} onChange={(e) => setClientForm({ ...clientForm, stage: e.target.value as Stage })}>
                {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select></label>
            <label>Deal value ($)
              <input type="number" min={0} max={10000000} step="any" value={clientForm.dealValue} placeholder="1500"
                onChange={(e) => setClientForm({ ...clientForm, dealValue: e.target.value })} /></label>
            <label>Last contact
              <input type="date" value={clientForm.lastContactAt}
                onChange={(e) => setClientForm({ ...clientForm, lastContactAt: e.target.value })} /></label>
            <label>Next follow-up *
              <input type="date" value={clientForm.nextFollowupAt}
                onChange={(e) => setClientForm({ ...clientForm, nextFollowupAt: e.target.value })} /></label>
            <label>List
              <select value={clientForm.segment} onChange={(e) => setClientForm({ ...clientForm, segment: e.target.value })}>
                <option value="warm">Warm silent client</option>
                <option value="past">Past client (reactivate)</option>
                <option value="proposal">Proposal sent</option>
              </select></label>
            <label className="wide">Next step (always set one)
              <input value={clientForm.nextStep} maxLength={300} placeholder="Send message 1, book call, send proposal…"
                onChange={(e) => setClientForm({ ...clientForm, nextStep: e.target.value })} /></label>
            <label className="wide">Notes
              <textarea value={clientForm.notes} maxLength={2000} rows={2}
                placeholder="What did they want? Why did they go silent? What did you last send?"
                onChange={(e) => setClientForm({ ...clientForm, notes: e.target.value })} /></label>
          </div>
          <div className="crm-actions">
            <button className="btn btn-primary btn-sm" onClick={saveClient} disabled={crmBusy || !clientForm.name.trim()}>
              {crmBusy ? "Saving…" : editingClientId ? "Save changes" : "Add client"}
            </button>
            {editingClientId && (
              <button className="btn btn-ghost btn-sm" onClick={() => { setEditingClientId(null); setClientForm(emptyClientForm); }}>Cancel edit</button>
            )}
          </div>
        </div>


        {shownClients.length === 0 ? clientTable([]) : (
          <div className="revival-list">
            {shownClients.map((c) => (
              <article className="revival-card" key={c.id}>
                <div className="revival-head">
                  <div>
                    <b>{c.name}{c.company ? ` · ${c.company}` : ""}</b>
                    <p>
                      {c.deal_value ? `${money(c.deal_value)} deal · ` : ""}
                      {c.last_contact_at ? `last contact ${fmtDate(c.last_contact_at)} · ` : ""}
                      {c.next_followup_at ? dueLabel(c.next_followup_at).text.toLowerCase() : "no follow-up date set"}
                    </p>
                    <p className="client-meta"><span className="meta-chip">{silenceDays(c)===null?"Silence unknown":silenceDays(c)===0?"Contacted today":`${silenceDays(c)}d silent`}</span><span className="meta-chip meta-chance">{replyChance(c)}% reply chance</span>{c.deal_value?<span className="meta-chip">{money(c.deal_value)} at stake</span>:null}</p>
                  </div>
                  <span className={`status-chip stage-${c.stage}`}>{STAGES.find((s) => s.id === c.stage)?.label}</span>
                </div>
                {c.notes && <p className="client-notes">{c.notes}</p>}
                <div className="easy-msgs" aria-label="Easy reply messages">{easyMessages(c).map(([label,msg])=>(<button key={label} type="button" onClick={()=>copyText(msg)} title={msg}><Ic d={ICONS.chat}/>{label}</button>))}</div>
                {c.email && <div className="crm-actions">
                  <a className="btn btn-ghost btn-sm" href={composeUrl("gmail", c.email, "Quick one", easyMessages(c)[0][1])} target="_blank" rel="noreferrer">Open in Gmail ↗</a>
                  <a className="btn btn-ghost btn-sm" href={composeUrl("outlook", c.email, "Quick one", easyMessages(c)[0][1])} target="_blank" rel="noreferrer">Open in Outlook ↗</a>
                  <span className="microcopy">Opens your own mailbox, message ready. You press send.</span>
                </div>}
                <p className="client-links">
                  {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}
                  {c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>}
                  {c.linkedin_url && <a href={c.linkedin_url} target="_blank" rel="noreferrer">LinkedIn ↗</a>}
                  {c.social_url && <a href={c.social_url} target="_blank" rel="noreferrer">Social ↗</a>}
                </p>
                <p className="next-step"><b>Next step:</b> {c.next_step || "not set — set one so this client never goes quiet again"}{c.next_followup_at ? ` · ${dueLabel(c.next_followup_at).text}` : " · no date set"}{c.meeting_booked ? " · meeting booked" : ""}{c.paid_at ? " · paid" : ""}</p>
                <div className="easy-msgs" aria-label="Message packs">
                  {(["proposal","testimonial","referral"] as const).map((kind)=>(
                    <span key={kind} className="pack-group"><small>{kind === "proposal" ? "Proposal silence" : kind === "testimonial" ? "Testimonial" : "Referral"}:</small>
                    {packMessages(kind, c).map(([label,msg])=>(<button key={label} type="button" onClick={()=>copyText(msg)} title={msg}>{label}</button>))}</span>))}
                </div>
                {replyFor === c.id && (
                  <div className="reply-mode">
                    <span className="mono">They replied — paste it here</span>
                    <textarea value={replyText} maxLength={4000} rows={3} placeholder="Paste their exact reply…"
                      onChange={(e)=>setReplyText(e.target.value)} />
                    <div className="crm-actions">
                      <button type="button" className="btn btn-primary btn-sm" disabled={!replyText.trim()} onClick={()=>analyzeReply(c)}>What do I answer?</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={()=>{setReplyFor(null);setReplyAdvice(null);setReplyText("");}}>Close</button>
                    </div>
                    {replyAdvice && (<div className="reply-advice">
                      <p><b>{replyAdvice.label}.</b> {replyAdvice.nextStep}</p>
                      <p className="revival-touch">“{replyAdvice.answer}”</p>
                      <div className="crm-actions">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={()=>copyText(replyAdvice.answer)}>Copy answer</button>
                        {c.email && <a className="btn btn-ghost btn-sm" href={composeUrl("gmail", c.email, "Re: your reply", replyAdvice.answer)} target="_blank" rel="noreferrer">Open in Gmail ↗</a>}
                        {c.email && <a className="btn btn-ghost btn-sm" href={composeUrl("outlook", c.email, "Re: your reply", replyAdvice.answer)} target="_blank" rel="noreferrer">Open in Outlook ↗</a>}
                        {bookingLink && <button type="button" className="btn btn-ghost btn-sm" onClick={()=>copyText(bookingLink)}>Copy booking link</button>}
                        {paymentLink && <button type="button" className="btn btn-ghost btn-sm" onClick={()=>copyText(paymentLink)}>Copy payment link</button>}
                        <button type="button" className="btn btn-primary btn-sm" disabled={crmBusy} onClick={()=>setClientStage(c, replyAdvice.stage === "lost" ? "lost" : "replied")}>Mark {replyAdvice.stage === "lost" ? "lost" : "replied"} + stop follow-ups</button>
                      </div>
                      <p className="microcopy">You send it yourself. Thawlo never auto-sends.</p>
                    </div>)}
                  </div>)}
                <div className="status-row" role="group" aria-label={`Stage for ${c.name}`}>
                  {STAGES.map((s) => (
                    <button key={s.id} type="button" className={c.stage === s.id ? "on" : ""} disabled={crmBusy}
                      onClick={() => setClientStage(c, s.id)}>{s.label}</button>
                  ))}
                </div>
                <div className="crm-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setView("check")}>Check thread</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => {setFollowForm({...followForm,clientId:c.id,title:`Follow up with ${c.name}`});setView("followups");}}>Set follow-up</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={crmBusy} onClick={() => createSequence(c)}>Start 4-touch plan</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setReplyFor(replyFor === c.id ? null : c.id); setReplyAdvice(null); }}>They replied</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={crmBusy} onClick={async () => { if (await crmWrite("/api/clients", "PATCH", { id: c.id, meetingBooked: !c.meeting_booked })) setNotice(c.meeting_booked ? "Meeting unmarked." : `Meeting booked with ${c.name}. Send one reminder the day before.`); }}>{c.meeting_booked ? "Meeting booked ✓" : "Mark meeting booked"}</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={crmBusy} onClick={async () => { if (await crmWrite("/api/clients", "PATCH", { id: c.id, paid: !c.paid_at, moneyRecovered: !c.paid_at ? (Number(c.deal_value) || null) : null, stage: !c.paid_at ? "won" : c.stage })) setNotice(c.paid_at ? "Paid unmarked." : `${c.name} marked paid and won. Ask for a testimonial while it is fresh.`); }}>{c.paid_at ? "Paid ✓" : "Mark paid"}</button>
                  {bookingLink && <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyText(bookingLink)}>Copy booking link</button>}
                  {paymentLink && <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyText(paymentLink)}>Copy payment link</button>}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => editClient(c)}>Edit</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={crmBusy} onClick={() => deleteClient(c)}>Delete</button>
                </div>
              </article>
            ))}
          </div>
        )}

        </div>
<div hidden={view!=="followups"}><h2 className="dash-h2" id="followups">Follow-ups</h2>
        <div className="dash-card crm-form-card">
          <span className="mono">Add a follow-up</span>
          <div className="crm-form">
            <label>Client (optional)
              <select value={followForm.clientId} onChange={(e) => setFollowForm({ ...followForm, clientId: e.target.value })}>
                <option value="">No client — general</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company ? ` · ${c.company}` : ""}</option>)}
              </select></label>
            <label>Channel
              <select value={followForm.channel} onChange={(e) => setFollowForm({ ...followForm, channel: e.target.value })}>
                {CHANNELS.map((ch) => <option key={ch} value={ch}>{ch === "x" ? "X" : ch[0].toUpperCase() + ch.slice(1)}</option>)}
              </select></label>
            <label className="wide">Title *
              <input id="followup-title" value={followForm.title} maxLength={160} placeholder="Send message 2 with the helpful note"
                onChange={(e) => setFollowForm({ ...followForm, title: e.target.value })} /></label>
            <label>Due
              <input type="datetime-local" value={followForm.dueAt}
                onChange={(e) => setFollowForm({ ...followForm, dueAt: e.target.value })} /></label>
            <label className="wide">Message to send
              <textarea value={followForm.message} maxLength={2000} rows={2}
                placeholder="Paste the exact message here. It will be waiting in your Today plan."
                onChange={(e) => setFollowForm({ ...followForm, message: e.target.value })} /></label>
          </div>
          <div className="crm-actions">
            <button className="btn btn-primary btn-sm" onClick={saveFollowup} disabled={crmBusy || !followForm.title.trim()}>
              {crmBusy ? "Saving…" : "Set follow-up"}
            </button>
          </div>
        </div>

        {pendingFollowups.length === 0 && finishedFollowups.length === 0 ? (
          <EmptyState icon="followups" title="No follow-ups yet" sub="Start a 4-touch plan from Clients: Day 3, 7, 14, then a kind close." action="Go to clients" onAction={()=>setView("clients")} />
        ) : (
          <div className="plan-list">
            {pendingFollowups.map((f) => {
              const c = f.client_id ? clientById.get(f.client_id) : undefined;
              const d = dueLabel(f.due_at);
              return (
                <article className={`plan-card${d.overdue ? " overdue" : ""}`} key={f.id}>
                  <div className="plan-head">
                    <b>{f.title}</b>
                    <span className={`status-chip${d.overdue ? " st-overdue" : ""}`}>{d.text}</span>
                  </div>
                  <p className="next-step">{c ? `${c.name} · ` : ""}via {f.channel} · {fmt(f.due_at)}</p>
                  {f.message && <p className="revival-touch">“{f.message}”</p>}
                  <div className="crm-actions">
                    {f.message && <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyText(f.message as string)}>Copy message</button>}
                    <button type="button" className="btn btn-primary btn-sm" disabled={crmBusy} onClick={() => setFollowupStatus(f, "done")}>Done</button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={crmBusy} onClick={() => setFollowupStatus(f, "skipped")}>Skip</button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={crmBusy} onClick={() => deleteFollowup(f)}>Delete</button>
                  </div>
                </article>
              );
            })}
            {finishedFollowups.map((f) => (
              <article className="plan-card finished" key={f.id}>
                <div className="plan-head">
                  <b>{f.title}</b>
                  <span className={`status-chip${f.status === "done" ? " st-replied" : ""}`}>{f.status}</span>
                </div>
                <p className="next-step">
                  {f.client_id && clientById.get(f.client_id) ? `${clientById.get(f.client_id)!.name} · ` : ""}
                  {f.completed_at ? fmtDate(f.completed_at) : fmtDate(f.due_at)}
                </p>
                <div className="crm-actions">
                  <button type="button" className="btn btn-ghost btn-sm" disabled={crmBusy} onClick={() => setFollowupStatus(f, "pending")}>Reopen</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={crmBusy} onClick={() => deleteFollowup(f)}>Delete</button>
                </div>
              </article>
            ))}
          </div>
        )}

        </div>
<div hidden={view!=="credits"}><h2 className="dash-h2">Your plan and limit</h2>
        <div className="dash-grid">
          <div className="dash-card quota-card">
            <span className="mono">Your limit</span>
            <strong>{q.remainingToday} left today</strong>
            <Bar used={q.usedToday} total={q.daily} label="Today" />
            <Bar used={q.usedPeriod} total={q.period} label={q.periodLabel} />
            <p>Daily limit starts fresh {fmt(q.dailyResetAt)} (midnight UTC). Plan limit starts fresh {fmt(q.periodResetAt)}.</p>
          </div>
          <div className="dash-card">
            <span className="mono">What each plan gives</span>
            <ul className="plan-limits">
              <li className={plan === "trial" ? "on" : ""}>Trial · 5 credits in 7 days</li>
              <li className={plan === "monthly" && !me.entitlement?.expiresAt ? "on" : ""}>Monthly $9.99 · 50 credits a month, max 5 a day</li>
              <li className={plan === "founding" ? "on" : ""}>Founding $49 · 100 credits a month, max 10 a day, product lifetime</li>
            </ul>
          </div>
        </div>

        <div className="dash-actions">
          <button type="button" className="btn btn-primary" onClick={()=>setView("check")}>Check a silent client →</button>
          {!me.entitlement && (<>
            <label style={{display:"flex",gap:10,alignItems:"flex-start",fontSize:14,lineHeight:1.45,maxWidth:420}}>
              <input type="checkbox" checked={termsOk} onChange={e=>setTermsOk(e.target.checked)} required style={{marginTop:3,width:18,height:18,flexShrink:0}} />
              <span>I accept the <a href="/terms" target="_blank" rel="noreferrer">Terms</a>, including what "lifetime" means for founding.</span>
            </label>
            <button className="btn btn-ghost" onClick={startTrial} disabled={busy||!termsOk}>{busy ? "Starting…" : "Start 7-day free trial"}</button>
          </>)}
          {plan !== "founding" && <a className="btn btn-ghost" href={foundingUrl}>Get founding · $49 once</a>}
        </div>

        </div>
<div hidden={view!=="credits"}><h2 className="dash-h2">Your rhythm</h2>
        <div className="dash-grid retention-grid">
          <div className="dash-card">
            <span className="mono">Day streak</span>
            <strong>{streak} {streak === 1 ? "day" : "days"}</strong>
            <p>{streak > 0
              ? "Days in a row you checked a silent client. Small and steady wins replies."
              : "Check one silent client today to start your streak."}</p>
          </div>
          <div className="dash-card">
            <span className="mono">Weekly goal</span>
            <strong>{Math.min(weekChecks, 5)} / 5 checks</strong>
            <Bar used={Math.min(weekChecks, 5)} total={5} label="This week (from Monday)" />
            <p>{weekChecks >= 5
              ? "Goal done for this week. Now wait for replies and answer fast."
              : `${5 - weekChecks} more ${5 - weekChecks === 1 ? "check" : "checks"} to hit your goal this week.`}</p>
          </div>
          <div className="dash-card">
            <span className="mono">Replies</span>
            <strong>{replyRate === null ? "No sends yet" : `${replyRate}% replied`}</strong>
            <div className="reply-chart" role="img"
              aria-label={replyRate === null ? "No messages marked sent yet" : `${repliedCount} replies from ${sentCount} sent`}>
              <div className="reply-row"><span>Sent</span>
                <div className="reply-track"><span className="reply-bar sent" style={{ width: sentCount ? "100%" : "0%" }} /></div>
                <b>{sentCount}</b></div>
              <div className="reply-row"><span>Replied</span>
                <div className="reply-track"><span className="reply-bar replied" style={{ width: sentCount ? `${(repliedCount / sentCount) * 100}%` : "0%" }} /></div>
                <b>{repliedCount}</b></div>
            </div>
            <p>{replyRate === null
              ? "Mark a client as sent below. Your reply rate will show here, honestly."
              : "From the clients you marked sent and replied. Your own numbers, nothing added."}</p>
          </div>
        </div>

        </div>
<div hidden={view!=="check"} id="check-tool"><h2 className="dash-h2">Check a silent client</h2><p className="dash-sub">Paste the thread. Thawlo finds why they went silent, reply chance, and messages that make replying easy.</p>{visited.check&&<Demo popupOn={false} />}{revivals.length===0&&<EmptyState icon="check" title="No checks yet" sub="Your checked clients and saved messages will show here after your first check." />}
        {revivals.length > 0 && (<><h2 className="dash-h2" id="revivals">Your silent clients</h2>
          <div className="revival-list">
            {revivals.map((r) => (
              <article className="revival-card" key={r.id}>
                <div className="revival-head">
                  <span className={`score-chip ${r.score >= 45 ? "warm" : "cold"}`}>{r.score}</span>
                  <div>
                    <b>{r.verdict}</b>
                    <p>{new Date(r.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {r.diagnosis?.stallReason ?? ""}</p>
                  </div>
                  <span className={`status-chip st-${r.status}`}>{r.status}</span>
                </div>
                {r.diagnosis?.touches?.[0] && <p className="revival-touch">“{r.diagnosis.touches[0].message}”</p>}
                <p className="next-step"><b>Do this next:</b> {nextStep(r)}</p>
                <div className="status-row" role="group" aria-label="Update status">
                  {["draft", "sent", "replied", "closed"].map((st) => (
                    <button key={st} type="button" className={r.status === st ? "on" : ""} onClick={() => setStatus(r.id, st)}>{st}</button>
                  ))}
                </div>
              </article>
            ))}
          </div></>)}

        </div>
{templates.length > 0 && (<div hidden={view!=="check"}><h2 className="dash-h2">Your saved messages</h2>
          <div className="template-list">
            {templates.map((t, i) => (
              <article className="template-card" key={`${t.day}-${i}`}>
                <button type="button" className="link-btn copy-btn" onClick={() => copyTemplate(t.message, i)}>
                  {copiedTemplate === i ? "Copied" : "Copy"}
                </button>
                <span className="mono">{t.day}</span>
                <p className="template-msg">{t.message}</p>
                <p className="template-from">From: {t.verdict}</p>
              </article>
            ))}
          </div>
        </div>)}
<div hidden={view!=="today"}><h2 className="dash-h2" id="activity">Recent</h2>
        {activity.length===0?(<button type="button" className="empty-now" onClick={()=>setView("check")}><span><Ic d={ICONS.check}/></span><b>First check</b><small>Start →</small></button>):(
        <div className="recent-row">{activity.slice(0,6).map(a=>(<div key={a.key} className="recent-card"><span className="recent-icon">{{Checked:"◎",Client:"◎",Won:"✓",Lost:"✕","Follow-up":"↻",Done:"✓",Skipped:"→"}[a.label]||"•"}</span><b>{a.label}</b><small>{fmtDate(a.at)}</small><p>{a.text}</p></div>))}</div>)}
        </div>
<div hidden={view!=="profile"}><h2 className="dash-h2" id="profile">Your profile and voice</h2>{!profile.displayName&&!profile.headline&&!profile.voice&&<EmptyState icon="profile" title="Profile is blank" sub="Add your name, offer and voice below. Messages will sound like you, not a template." />}
        <div className="dash-card profile-card">
          <div className="profile-hero">
            <span className="avatar-initials" aria-hidden="true">{(profile.displayName || firstName).trim().split(/\s+/).slice(0,2).map((w: string) => w[0]?.toUpperCase()).join("") || "T"}</span>
            <div><b>{profile.displayName || firstName}</b><p>{profile.headline || me.planLabel}{profile.timezone ? ` · ${profile.timezone}` : ""}</p></div>
            <span className="status-chip st-replied">{me.planLabel}</span>
          </div>
          <div className="profile-progress"><div><b>{Math.round([profile.displayName,profile.headline,profile.goal,profile.offer,profile.voice,profile.niche].filter(Boolean).length/6*100)}% ready</b><small>More you add, more messages sound like you.</small></div><div className="quota-track"><span style={{width:`${[profile.displayName,profile.headline,profile.goal,profile.offer,profile.voice,profile.niche].filter(Boolean).length/6*100}%`}} /></div></div>
<div className="visual-row profile-stats"><button type="button" className="visual-card" onClick={()=>setView("credits")}><span className="vc-icon vc-indigo"><Ic d={ICONS.credits}/></span><b>{me.credits?.balance ?? q.remainingPeriod}</b><small>Credits left</small></button><button type="button" className="visual-card" onClick={()=>setView("clients")}><span className="vc-icon vc-teal"><Ic d={ICONS.clients}/></span><b>{clients.length}</b><small>Clients saved</small></button><button type="button" className="visual-card" onClick={()=>setView("followups")}><span className="vc-icon vc-rose"><Ic d={ICONS.followups}/></span><b>{dueTodayCount}</b><small>Due today</small></button><button type="button" className="visual-card" onClick={()=>setView("check")}><span className="vc-icon vc-indigo"><Ic d={ICONS.check}/></span><b>New check</b><small>Bring one back</small></button></div>
          <div className="profile-grid crm-profile-grid">
            <label>Your name<input value={profile.displayName} maxLength={80} onChange={(e) => setProfile({ ...profile, displayName: e.target.value })} placeholder="Nobir" /></label>
            <label>Headline<input value={profile.headline} maxLength={160} onChange={(e) => setProfile({ ...profile, headline: e.target.value })} placeholder="Social Media Marketing Strategist" /></label>
            <label className="wide">Your goal<input value={profile.goal} maxLength={300} onChange={(e) => setProfile({ ...profile, goal: e.target.value })} placeholder="Win 2 clients this month from people who went silent" /></label>
            <label>LinkedIn link<input value={profile.linkedinUrl} maxLength={500} onChange={(e) => setProfile({ ...profile, linkedinUrl: e.target.value })} placeholder="linkedin.com/in/you" /></label>
            <label>Website<input value={profile.website} maxLength={500} onChange={(e) => setProfile({ ...profile, website: e.target.value })} placeholder="yoursite.com" /></label>
            <label>Instagram link<input value={profile.instagramUrl} maxLength={500} onChange={(e) => setProfile({ ...profile, instagramUrl: e.target.value })} placeholder="instagram.com/you" /></label>
            <label>X link<input value={profile.xUrl} maxLength={500} onChange={(e) => setProfile({ ...profile, xUrl: e.target.value })} placeholder="x.com/you" /></label>
            <label>Your niche<input value={profile.niche} maxLength={120} onChange={(e) => setProfile({ ...profile, niche: e.target.value })} placeholder="Coaching, design, consulting..." /></label>
            <label className="wide">Your offer and price<input value={profile.offer} maxLength={500} onChange={(e) => setProfile({ ...profile, offer: e.target.value })} placeholder="90-day system, $1,500" /></label>
            <label>Timezone<select value={profile.timezone} onChange={(e) => setProfile({ ...profile, timezone: e.target.value })}>
              <option value="">Auto (your device)</option>
              {["Asia/Dhaka","Asia/Kolkata","Asia/Dubai","Europe/London","Europe/Berlin","America/New_York","America/Chicago","America/Los_Angeles","Australia/Sydney","UTC"].map((tz) => <option key={tz} value={tz}>{tz}</option>)}
            </select></label>
            <label>Notifications<select value={profile.notifications} onChange={(e) => { setProfile({ ...profile, notifications: e.target.value }); const v = e.target.value !== "off"; setNotif(v); localStorage.setItem("thawlo-notif", v ? "on" : "off"); }}>
              <option value="on">On — follow-up reminders in Today</option>
              <option value="off">Off</option>
            </select></label>
            <label className="wide">Voice sample<textarea value={profile.voice} maxLength={2000} rows={3} onChange={(e) => setProfile({ ...profile, voice: e.target.value })} placeholder="Paste 2-3 messages in your normal tone." /></label>
          </div>
<p className="profile-note">LinkedIn auto-import needs LinkedIn permission. Paste your link for now.</p>
          {(profile.linkedinUrl || profile.website || profile.instagramUrl || profile.xUrl) && (
            <p className="client-links">
              {profile.linkedinUrl && <a href={profile.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn ↗</a>}
              {profile.website && <a href={profile.website} target="_blank" rel="noreferrer">Website ↗</a>}
              {profile.instagramUrl && <a href={profile.instagramUrl} target="_blank" rel="noreferrer">Instagram ↗</a>}
              {profile.xUrl && <a href={profile.xUrl} target="_blank" rel="noreferrer">X ↗</a>}
            </p>
          )}
          <button className="btn btn-primary" onClick={saveProfile} disabled={busy}>{busy ? "Saving…" : "Save my profile"}</button><button type="button" className="logout-bottom" onClick={logout}>Log out</button>
        </div>

        
        </div>
<div hidden={view!=="credits"}><h2 className="dash-h2" id="credits">Credits</h2>
        <div className="dash-grid">
          <div className="dash-card quota-card">
            <span className="mono">Credit balance</span>
            <strong>{me.credits?.balance ?? q.remainingPeriod} credits left</strong>
            <Bar used={me.credits?.used ?? q.usedPeriod} total={me.credits?.total ?? q.period} label="Used this period" />
            <p>1 credit = 1 silent-client check. {me.credits?.dailyBalance ?? q.remainingToday} of {me.credits?.dailyTotal ?? q.daily} daily credits left today. Balance starts fresh {fmt(me.credits?.resetAt || q.periodResetAt)}. Unused credits do not carry over.</p>
          </div>
          <div className="dash-card">
            <span className="mono">Recent credit use</span>
            {(me.credits?.history ?? []).length === 0 ? <EmptyState icon="credits" title="No credit use yet" sub="Your first check will show here, 1 credit at a time." action="Check a client" onAction={()=>setView("check")} /> : (
              <ul className="credit-history">{me.credits.history.slice(0, 8).map((h: any, i: number) => (
                <li key={i}><span>Silent-client check</span><b>-1 credit</b><span className="mono">{fmtDate(h.at)}</span></li>))}
              </ul>)}
          </div>
        </div>

        </div>
<div hidden={view!=="billing"}><h2 className="dash-h2" id="billing">Billing</h2><div className="visual-row"><button type="button" className="visual-card" onClick={()=>setView("credits")}><span className="vc-icon vc-indigo"><Ic d={ICONS.credits}/></span><b>{me.credits?.balance ?? q.remainingPeriod} credits</b><small>Balance and use</small></button><a className="visual-card" href={foundingUrl}><span className="vc-icon vc-amber"><Ic d={ICONS.star}/></span><b>{plan==="founding"?"Founding for life":"Founding $49"}</b><small>{plan==="founding"?"Paid once":"Pay once, never again"}</small></a><a className="visual-card" href="https://gumroad.com/library" target="_blank" rel="noreferrer"><span className="vc-icon vc-violet"><Ic d={ICONS.billing}/></span><b>Receipts</b><small>Gumroad library ↗</small></a></div>
        <div className="dash-card">
          <span className="mono">Your invoices and receipts</span>
          {(me.billing ?? []).length === 0 ? (
            <EmptyState icon="billing" title="No invoices yet" sub="When you pay, your invoice shows here to download any time." />
          ) : (
            <ul className="billing-list invoice-list">{me.billing.map((b: any, i: number) => {
              const st = b.cancelledAt && b.status === "active" ? "cancelled · ends " + fmtDate(b.expiresAt) : b.status;
              return (
              <li key={i} className="invoice-card">
                <div className="invoice-head"><span className="invoice-mark" aria-hidden="true"><Ic d={ICONS.billing}/></span>
                  <div><b>{b.plan === "founding" ? "Founding · product lifetime" : b.plan === "monthly" ? "Monthly" : "Free trial"}</b>
                  <small>{b.invoiceNo} · for {profile.displayName || me.user.email}</small></div>
                  <span className={`status-chip st-${b.status === "active" && !b.cancelledAt ? "replied" : "closed"}`}>{st}</span>
                  <b className="invoice-amount">{b.amount}</b></div>
                <p>{fmtDate(b.createdAt)} · Sale {String(b.saleId).slice(0, 24)} · via {b.provider === "gumroad" ? "Gumroad" : b.provider}
                {b.offerCode ? ` · Offer ${b.offerCode}` : ""}
                {b.plan === "monthly" && b.status === "active" && !b.cancelledAt ? " · Renews monthly. Cancel anytime on Gumroad." : ""}
                {b.expiresAt && b.plan !== "monthly" ? ` · Ends ${fmtDate(b.expiresAt)}` : ""}
                {b.refundedAt ? ` · Refunded ${fmtDate(b.refundedAt)}` : ""}</p>
                <div className="invoice-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => downloadInvoice(b)}>Download invoice (PDF)</button>
                  <a className="link-btn" href="https://gumroad.com/library" target="_blank" rel="noreferrer">Gumroad receipt{b.plan === "monthly" && b.status === "active" ? " and cancel" : ""} ↗</a>
                </div>
              </li>); })}
            </ul>)}
          <span className="mono billing-activity-title">Billing activity</span>
          {(me.billing ?? []).length > 0 && <button type="button" className="link-btn" onClick={downloadBillingCsv}>Download full billing history (CSV)</button>}
          {(me.billingActivity ?? []).length === 0 ? (
            <EmptyState icon="billing" title="No billing activity yet" sub="Payments, cancellations, refunds and trial starts will show here." />
          ) : (
            <ul className="billing-activity">{me.billingActivity.map((e: any, i: number) => (
              <li key={i}><span className={`activity-dot act-${e.event}`} aria-hidden="true" />
                <div><b>{({payment:"Payment received",trial_started:"Free trial started",cancelled:"Cancelled",refunded:"Refunded",disputed:"Dispute opened",expired:"Plan ended"} as any)[e.event] || e.event}</b>
                <small>{e.detail}{e.amount ? ` · ${e.amount}` : ""}</small></div>
                <span className="mono">{fmtDate(e.at)}</span></li>))}
            </ul>)}
          <p className="profile-note">7-day money-back: if Thawlo is not for you, ask within 7 days of payment with a real reason. Fair use applies, see <a className="link-btn" href="/terms">Terms</a>. We reply within 2 business days.</p>
          <div className="crm-form">
            <label>Refund reason
              <select value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })}>
                <option value="">Pick a reason</option>
                <option value="did-not-work-for-me">It did not work for me</option>
                <option value="bought-by-mistake">Bought by mistake</option>
                <option value="too-expensive">Too expensive right now</option>
                <option value="missing-feature">A feature I need is missing</option>
                <option value="other">Other</option>
              </select></label>
            <label className="wide">Tell us what happened
              <textarea rows={3} maxLength={1000} value={refund.detail} onChange={(e) => setRefund({ ...refund, detail: e.target.value })} placeholder="What did you try? What went wrong?" /></label>
          </div>
          <button className="btn btn-ghost" disabled={busy} onClick={() => accountAction({ action: "refund-request", ...refund })}>Ask for a refund</button>
        </div>

        </div>
<div hidden={view!=="settings"}><h2 className="dash-h2" id="settings">Settings</h2>{clients.length===0&&revivals.length===0&&<EmptyState icon="settings" title="New account, clean start" sub="No clients, checks or activity yet. Everything here starts at zero and fills with your real work." />}<div className="visual-row"><button type="button" className="visual-card" onClick={()=>setView("profile")}><span className="vc-icon vc-indigo"><Ic d={ICONS.profile}/></span><b>Profile</b><small>Name, voice, links</small></button><button type="button" className="visual-card" onClick={()=>setView("billing")}><span className="vc-icon vc-violet"><Ic d={ICONS.billing}/></span><b>Billing</b><small>Plan and receipts</small></button><button type="button" className="visual-card" onClick={()=>setView("tools")}><span className="vc-icon vc-teal"><Ic d={ICONS.tools}/></span><b>Google</b><small>Sheets, Docs, Drive</small></button><button type="button" className="visual-card" onClick={()=>setView("exports")}><span className="vc-icon vc-violet"><Ic d={ICONS.exports}/></span><b>Your data</b><small>Export anytime</small></button></div>
        <div className="dash-card">
          <ul className="settings-list">
            <li><div><b>Email</b><p>{me.user.email} · Plan: {me.planLabel}</p></div></li>
            <li><div><b>Password</b><p>We email you a safe link to set a new password.</p></div>
              <button className="btn btn-ghost btn-sm" onClick={async () => { const { forgotPassword } = await import("@/lib/auth-client"); await forgotPassword(me.user.email).catch(() => {}); setNotice("If this email has a password account, a reset link is on its way. Check spam too."); }}>Email me a reset link</button></li>
            <li><div><b>Google</b><p>Connect Google in Integrations below for Sheets, Docs and Drive export.</p></div>
              <a className="btn btn-ghost btn-sm" href="#tools">Open integrations</a></li>
            <li><div><b>Follow-up reminders</b><p>Shown in your Today plan. Email reminders are not on yet, we will not pretend otherwise.</p></div>
              <button className="btn btn-ghost btn-sm" onClick={() => { const v = !notif; setNotif(v); localStorage.setItem("thawlo-notif", v ? "on" : "off"); }}>{notif ? "On" : "Off"}</button></li>
            <li><div><b>Workspace</b><p>Switch workspace, add one, or invite your team below.</p></div></li><li><div><b>Privacy</b><p>Your chats make your answer only. Thawlo never sends for you.</p></div><a className="btn btn-ghost btn-sm" href="/privacy">Privacy</a></li><li><div><b>Terms and refund</b><p>7-day money-back with a real reason.</p></div><span><a className="btn btn-ghost btn-sm" href="/terms">Terms</a> <a className="btn btn-ghost btn-sm" href="/refund">Refund</a></span></li><li><div><b>Delete my saved data</b><p>Deletes clients, follow-ups, checks and Google link. Login and plan stay. For full account deletion, email nobir.contact@gmail.com.</p></div>
              <span className="delete-row"><input value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} placeholder="Type DELETE" aria-label="Type DELETE to confirm" />
              <button className="btn btn-ghost btn-sm danger" disabled={busy || deleteConfirm !== "DELETE"} onClick={() => accountAction({ action: "delete-data", confirm: deleteConfirm })}>Delete data</button></span></li>
          </ul>
        </div>

<div className="dash-card workspace-card"><div className="plus-ws"><b>{workspace}</b><small>{workspaceObj?`${workspaceObj.role} · ${workspaceObj.members.length} seats`:"My organization"}</small>
{(wsState?.workspaces||[]).filter((w:any)=>w.id!==wsState.activeId).map((w:any)=>(<button key={w.id} type="button" disabled={wsBusy} onClick={async()=>{await wsAction({action:"switch",id:w.id},`Workspace switched to ${w.name}.`);}}>Switch: {w.name}</button>))}
<div className="ws-invite"><input value={wsName} onChange={e=>setWsName(e.target.value)} placeholder="New workspace name" aria-label="New workspace name" onKeyDown={e=>{if(e.key==="Enter")document.getElementById("ws-create-btn")?.click();}} /><button id="ws-create-btn" type="button" disabled={wsBusy||!wsName.trim()} onClick={async()=>{const n=wsName.trim();if(n&&await wsAction({action:"create",name:n},`Workspace “${n}” created.`)){setWsName("");}}}>{wsBusy?"Saving…":"Add"}</button></div>
{workspaceObj&&workspaceObj.role!=="member"&&(<div className="ws-invite"><input value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="teammate@email.com" aria-label="Invite email" /><select value={inviteRole} onChange={e=>setInviteRole(e.target.value)} aria-label="Invite role"><option value="member">Member</option><option value="supervisor">Supervisor</option></select><button type="button" disabled={wsBusy||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim())} onClick={async()=>{const em=inviteEmail.trim().toLowerCase();if(await wsAction({action:"invite",id:workspaceObj.id,email:em,role:inviteRole},`Invite saved for ${em}. Seat opens when they sign in with that email.`))setInviteEmail("");}}>{wsBusy?"Saving…":"Invite"}</button></div>)}
{workspaceObj&&(<div className="ws-members">{workspaceObj.members.map((m:any)=>(<span key={m.email} className="ws-member"><i>{m.email.slice(0,1).toUpperCase()}</i><span>{m.email}<small>{m.role} · {m.status}</small></span></span>))}</div>)}
</div>
</div>
<div className="dash-card account-card"><b>Account</b><p>{me.user.email}</p><div className="crm-actions"><a className="btn btn-ghost btn-sm" href="/login">Sign in / switch account</a><button type="button" className="btn btn-ghost btn-sm" onClick={logout}>Log out everywhere here</button></div></div>
<button type="button" className="logout-bottom" onClick={logout}>Log out</button></div>
<div hidden={view!=="exports"} id="exports-tools"><h2 className="dash-h2" id="exports">Exports and report</h2>
        {visited.exports&&<ExportTools clients={clients} followups={followups} revivals={revivals}
          ownerLabel={profile.displayName || "Thawlo user"} />}

        </div>
<div hidden={view!=="tools"}><h2 className="dash-h2" id="tools">Integrations</h2>
        {visited.tools&&<Integrations />}
        {visited.tools&&<Ecosystem clients={clients} />}

        <p className="microcopy">You send every message yourself. Thawlo writes, you decide. Your limit starts fresh on its own.</p>
      </div></div></div></section>
    </main>
  );
}

