import {verifyUser} from "@/lib/entitlement";import {getReportData,reportLines,makePdf,makeDoc} from "@/lib/report";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(req:Request){const u=await verifyUser(req);if(!u)return Response.json({error:"Not signed in."},{status:401});
 const format=new URL(req.url).searchParams.get("format")||"pdf";const lines=reportLines(await getReportData(u.id,u.email));const date=new Date().toISOString().slice(0,10);
 if(format==="doc")return new Response(makeDoc(lines),{headers:{"Content-Type":"application/msword","Content-Disposition":`attachment; filename="thawlo-report-${date}.doc"`}});
 return new Response(new Uint8Array(makePdf(lines)),{headers:{"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="thawlo-report-${date}.pdf"`}});}
