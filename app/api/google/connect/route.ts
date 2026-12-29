import {verifyUser} from "@/lib/entitlement";import {googleConfigured,SCOPES,signState} from "@/lib/google";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(req:Request){const u=await verifyUser(req);if(!u)return Response.json({error:"Not signed in."},{status:401});
 if(!googleConfigured())return Response.json({error:"Google connection is not set up yet. Follow docs/google-integrations.md."},{status:503});
 const origin=new URL(req.url).origin;
 const url="https://accounts.google.com/o/oauth2/v2/auth?"+new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID!,redirect_uri:`${origin}/api/google/callback`,response_type:"code",scope:SCOPES,access_type:"offline",prompt:"consent",state:signState(u.id)});
 return Response.json({url});}
