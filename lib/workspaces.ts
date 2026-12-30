/** Workspaces (organization + supervisor/member seats), server-only.
 * Primary store: public.workspaces + workspace_members (migration 000010).
 * Until that migration is run in Supabase, the same shape is stored in
 * profiles.voice_profile.__workspaces (real Supabase row, account-bound,
 * survives devices) so nothing is local-only or fake. API shape identical. */
export type WsMember = { email: string; role: string; status: string };
export type Workspace = { id: string; name: string; role: string; members: WsMember[] };
export type WsState = { workspaces: Workspace[]; activeId: string; storage: "table" | "account" };

const ok = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
const H = (extra: Record<string, string> = {}) => {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  return { apikey: k, Authorization: `Bearer ${k}`, "Content-Type": "application/json", ...extra };
};
async function rest(path: string, init: RequestInit = {}, extra: Record<string, string> = {}) {
  if (!ok()) return { ok: false, status: 503, rows: [] as any[], missing: true };
  try {
    const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: H(extra), cache: "no-store" });
    const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch {}
    const missing = r.status === 404 || d?.code === "PGRST205" || d?.code === "42P01" || /does not exist|could not find/i.test(String(d?.message || t));
    return { ok: r.ok, status: r.status, rows: Array.isArray(d) ? d : [], missing };
  } catch { return { ok: false, status: 502, rows: [] as any[], missing: false }; }
}
const uid = () => globalThis.crypto.randomUUID();

async function accountState(userId: string, email: string): Promise<WsState> {
  const r = await rest(`profiles?id=eq.${userId}&select=voice_profile`);
  const saved = r.rows[0]?.voice_profile?.__workspaces;
  if (saved?.workspaces?.length) return { ...saved, storage: "account" };
  const ws: Workspace = { id: uid(), name: "My workspace", role: "owner", members: [{ email, role: "owner", status: "active" }] };
  const state: WsState = { workspaces: [ws], activeId: ws.id, storage: "account" };
  await saveAccount(userId, email, state);
  return state;
}
async function saveAccount(userId: string, email: string, state: WsState) {
  const r = await rest(`profiles?id=eq.${userId}&select=voice_profile,display_name`);
  const vp = { ...(r.rows[0]?.voice_profile ?? {}), __workspaces: { workspaces: state.workspaces, activeId: state.activeId } };
  await rest(`profiles?on_conflict=id`, { method: "POST", body: JSON.stringify({ id: userId, email, display_name: r.rows[0]?.display_name ?? null, voice_profile: vp }) }, { Prefer: "resolution=merge-duplicates" });
}

export async function getWorkspaces(userId: string, email: string): Promise<WsState> {
  // Claim invites for this email, then list owned + member workspaces.
  await rest(`workspace_members?email=ilike.${encodeURIComponent(email)}&status=eq.invited`, {
    method: "PATCH", body: JSON.stringify({ user_id: userId, status: "active" }),
  });
  const mine = await rest(`workspace_members?user_id=eq.${userId}&status=eq.active&select=workspace_id,role,email`);
  if (mine.missing) return accountState(userId, email);
  let rows = mine.rows;
  if (!rows.length) {
    const created = await rest(`workspaces`, { method: "POST", body: JSON.stringify({ owner_id: userId, name: "My workspace" }) }, { Prefer: "return=representation" });
    if (created.missing || !created.rows[0]) return accountState(userId, email);
    await rest(`workspace_members`, { method: "POST", body: JSON.stringify({ workspace_id: created.rows[0].id, user_id: userId, email, role: "owner", status: "active" }) });
    rows = [{ workspace_id: created.rows[0].id, role: "owner", email }];
  }
  const ids = rows.map((r: any) => r.workspace_id);
  const [ws, mem, prof] = await Promise.all([
    rest(`workspaces?id=in.(${ids.join(",")})&select=id,name&order=created_at.asc`),
    rest(`workspace_members?workspace_id=in.(${ids.join(",")})&select=workspace_id,email,role,status`),
    rest(`profiles?id=eq.${userId}&select=active_workspace_id`),
  ]);
  const workspaces: Workspace[] = ws.rows.map((w: any) => ({
    id: w.id, name: w.name,
    role: rows.find((r: any) => r.workspace_id === w.id)?.role || "member",
    members: mem.rows.filter((m: any) => m.workspace_id === w.id).map((m: any) => ({ email: m.email, role: m.role, status: m.status })),
  }));
  const activeId = workspaces.some((w) => w.id === prof.rows[0]?.active_workspace_id) ? prof.rows[0].active_workspace_id : workspaces[0]?.id || "";
  return { workspaces, activeId, storage: "table" };
}

export async function mutateWorkspaces(userId: string, email: string, body: any): Promise<{ state?: WsState; error?: string }> {
  const state = await getWorkspaces(userId, email);
  const action = String(body?.action || "");
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 80) : "";
  if (state.storage === "account") {
    if (action === "create") {
      if (!name) return { error: "Name the workspace." };
      if (state.workspaces.length >= 10) return { error: "10 workspaces max." };
      const ws: Workspace = { id: uid(), name, role: "owner", members: [{ email, role: "owner", status: "active" }] };
      state.workspaces.push(ws); state.activeId = ws.id;
    } else if (action === "switch") {
      if (!state.workspaces.some((w) => w.id === body.id)) return { error: "Workspace not found." };
      state.activeId = body.id;
    } else if (action === "invite") {
      const ws = state.workspaces.find((w) => w.id === body.id);
      const inviteEmail = String(body.email || "").trim().toLowerCase();
      if (!ws || ws.role === "member") return { error: "Only owner or supervisor can invite." };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(inviteEmail)) return { error: "That email looks wrong." };
      if (!ws.members.some((m) => m.email === inviteEmail))
        ws.members.push({ email: inviteEmail, role: body.role === "supervisor" ? "supervisor" : "member", status: "invited" });
    } else if (action === "rename") {
      const ws = state.workspaces.find((w) => w.id === body.id);
      if (!ws || !name) return { error: "Name the workspace." };
      ws.name = name;
    } else return { error: "Unknown action." };
    await saveAccount(userId, email, state);
    return { state };
  }
  // Table storage
  if (action === "create") {
    if (!name) return { error: "Name the workspace." };
    if (state.workspaces.length >= 10) return { error: "10 workspaces max." };
    const c = await rest(`workspaces`, { method: "POST", body: JSON.stringify({ owner_id: userId, name }) }, { Prefer: "return=representation" });
    if (!c.rows[0]) return { error: "Could not create. Try again." };
    await rest(`workspace_members`, { method: "POST", body: JSON.stringify({ workspace_id: c.rows[0].id, user_id: userId, email, role: "owner", status: "active" }) });
    await rest(`profiles?id=eq.${userId}`, { method: "PATCH", body: JSON.stringify({ active_workspace_id: c.rows[0].id }) });
  } else if (action === "switch") {
    if (!state.workspaces.some((w) => w.id === body.id)) return { error: "Workspace not found." };
    await rest(`profiles?id=eq.${userId}`, { method: "PATCH", body: JSON.stringify({ active_workspace_id: body.id }) });
  } else if (action === "invite") {
    const ws = state.workspaces.find((w) => w.id === body.id);
    const inviteEmail = String(body.email || "").trim().toLowerCase();
    if (!ws || ws.role === "member") return { error: "Only owner or supervisor can invite." };
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(inviteEmail)) return { error: "That email looks wrong." };
    await rest(`workspace_members?on_conflict=workspace_id,email`, { method: "POST", body: JSON.stringify({ workspace_id: ws.id, email: inviteEmail, role: body.role === "supervisor" ? "supervisor" : "member", status: "invited" }) }, { Prefer: "resolution=ignore-duplicates" });
  } else if (action === "rename") {
    const ws = state.workspaces.find((w) => w.id === body.id);
    if (!ws || !name) return { error: "Name the workspace." };
    await rest(`workspaces?id=eq.${ws.id}`, { method: "PATCH", body: JSON.stringify({ name, updated_at: new Date().toISOString() }) });
  } else return { error: "Unknown action." };
  return { state: await getWorkspaces(userId, email) };
}
