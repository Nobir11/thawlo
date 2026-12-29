import {verifyState,saveTokens} from "@/lib/google";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(req:Request){const url=new URL(req.url);const code=url.searchParams.get("code");const userId=verifyState(url.searchParams.get("state")||"");
 if(!code||!userId)return Response.redirect(`${url.origin}/dashboard?google=failed`);
 const tr=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:process.env.GOOGLE_CLIENT_ID!,client_secret:process.env.GOOGLE_CLIENT_SECRET!,redirect_uri:`${url.origin}/api/google/callback`,grant_type:"authorization_code"})});
 if(!tr.ok)return Response.redirect(`${url.origin}/dashboard?google=failed`);
 const t=await tr.json();let email="";try{const ui=await fetch("https://openidconnect.googleapis.com/v1/userinfo",{headers:{Authorization:`Bearer ${t.access_token}`}});if(ui.ok)email=(await ui.json()).email||""}catch{}
 await saveTokens(userId,t,email);return Response.redirect(`${url.origin}/dashboard?google=connected`);}
