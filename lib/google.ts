import crypto from "crypto";
export const googleConfigured=()=>Boolean(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET&&process.env.GOOGLE_TOKEN_ENCRYPTION_KEY);
export const SCOPES=["https://www.googleapis.com/auth/drive.file","https://www.googleapis.com/auth/spreadsheets","https://www.googleapis.com/auth/documents","openid","email"].join(" ");
const sb=()=>({apikey:process.env.SUPABASE_SERVICE_ROLE_KEY!,Authorization:`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,"Content-Type":"application/json"});
function key(){return crypto.createHash("sha256").update(process.env.GOOGLE_TOKEN_ENCRYPTION_KEY||"").digest()}
export function encrypt(s:string){const iv=crypto.randomBytes(12);const c=crypto.createCipheriv("aes-256-gcm",key(),iv);const e=Buffer.concat([c.update(s,"utf8"),c.final()]);return [iv,c.getAuthTag(),e].map(b=>b.toString("base64url")).join(".")}
export function decrypt(s:string){const[a,b,c]=s.split(".").map(x=>Buffer.from(x,"base64url"));const d=crypto.createDecipheriv("aes-256-gcm",key(),a);d.setAuthTag(b);return Buffer.concat([d.update(c),d.final()]).toString()}
export function signState(userId:string){const p=Buffer.from(JSON.stringify({u:userId,t:Date.now()})).toString("base64url");const sig=crypto.createHmac("sha256",process.env.GOOGLE_CLIENT_SECRET||"").update(p).digest("base64url");return p+"."+sig}
export function verifyState(s:string){const[p,sig]=s.split(".");if(!p||crypto.createHmac("sha256",process.env.GOOGLE_CLIENT_SECRET||"").update(p).digest("base64url")!==sig)return null;const d=JSON.parse(Buffer.from(p,"base64url").toString());return Date.now()-d.t<600000?d.u:null}
export async function saveTokens(userId:string,t:any,email?:string){
 await fetch(`${process.env.SUPABASE_URL}/rest/v1/google_connections`,{method:"POST",headers:{...sb(),Prefer:"resolution=merge-duplicates"},body:JSON.stringify({user_id:userId,google_email:email||null,access_token_enc:encrypt(t.access_token),refresh_token_enc:t.refresh_token?encrypt(t.refresh_token):undefined,expires_at:new Date(Date.now()+(t.expires_in||3600)*1000).toISOString(),updated_at:new Date().toISOString()})});
}
export async function getAccessToken(userId:string):Promise<string|null>{
 const r=await fetch(`${process.env.SUPABASE_URL}/rest/v1/google_connections?user_id=eq.${userId}&select=*&limit=1`,{headers:sb(),cache:"no-store"});
 if(!r.ok)return null;const row=(await r.json())[0];if(!row)return null;
 if(new Date(row.expires_at).getTime()>Date.now()+60000)return decrypt(row.access_token_enc);
 if(!row.refresh_token_enc)return null;
 const tr=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID!,client_secret:process.env.GOOGLE_CLIENT_SECRET!,refresh_token:decrypt(row.refresh_token_enc),grant_type:"refresh_token"})});
 if(!tr.ok)return null;const t=await tr.json();await saveTokens(userId,t,row.google_email);return t.access_token;
}
export async function googleStatus(userId:string){
 const r=await fetch(`${process.env.SUPABASE_URL}/rest/v1/google_connections?user_id=eq.${userId}&select=google_email,updated_at&limit=1`,{headers:sb(),cache:"no-store"});
 if(!r.ok)return{connected:false,setupNeeded:true};
 const row=(await r.json())[0];return{connected:Boolean(row),email:row?.google_email||null};
}
