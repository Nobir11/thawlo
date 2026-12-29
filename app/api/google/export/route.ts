import {verifyUser} from "@/lib/entitlement";import {getAccessToken,googleStatus} from "@/lib/google";import {getReportData,reportLines,makePdf} from "@/lib/report";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(req:Request){const u=await verifyUser(req);if(!u)return Response.json({error:"Not signed in."},{status:401});return Response.json(await googleStatus(u.id));}
export async function POST(req:Request){const u=await verifyUser(req);if(!u)return Response.json({error:"Not signed in."},{status:401});
 const token=await getAccessToken(u.id);if(!token)return Response.json({error:"Connect Google first."},{status:400});
 const {target}=await req.json().catch(()=>({}));const d=await getReportData(u.id,u.email);const lines=reportLines(d);
 const H={Authorization:`Bearer ${token}`,"Content-Type":"application/json"};
 try{
  if(target==="sheet"){
   const cr=await fetch("https://sheets.googleapis.com/v4/spreadsheets",{method:"POST",headers:H,body:JSON.stringify({properties:{title:`Thawlo clients ${new Date().toISOString().slice(0,10)}`},sheets:[{properties:{title:"Clients"}},{properties:{title:"Follow-ups"}}]})});
   if(!cr.ok)throw new Error("sheet create");const ss=await cr.json();
   const rows=[["Name","Company","Email","Phone","LinkedIn","Stage","Deal $","Notes","Last contact","Next follow-up"],...d.clients.map((c:any)=>[c.name,c.company||"",c.email||"",c.phone||"",c.linkedin_url||"",c.stage,c.deal_value||"",c.notes||"",String(c.last_contact_at||"").slice(0,10),String(c.next_followup_at||"").slice(0,10)])];
   const fr=[["Title","Channel","Due","Status","Message"],...d.followups.map((f:any)=>[f.title,f.channel,String(f.due_at).slice(0,10),f.status,f.message||""])];
   await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${ss.spreadsheetId}/values:batchUpdate`,{method:"POST",headers:H,body:JSON.stringify({valueInputOption:"USER_ENTERED",data:[{range:"Clients!A1",values:rows},{range:"Follow-ups!A1",values:fr}]})});
   await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${ss.spreadsheetId}:batchUpdate`,{method:"POST",headers:H,body:JSON.stringify({requests:[0,1].map(sheetId=>({repeatCell:{range:{sheetId,startRowIndex:0,endRowIndex:1},cell:{userEnteredFormat:{backgroundColor:{red:1,green:.36,blue:.11},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:"userEnteredFormat"}}))})});
   return Response.json({url:ss.spreadsheetUrl});}
  if(target==="doc"){
   const cr=await fetch("https://docs.googleapis.com/v1/documents",{method:"POST",headers:H,body:JSON.stringify({title:`Thawlo report ${new Date().toISOString().slice(0,10)}`})});
   if(!cr.ok)throw new Error("doc create");const doc=await cr.json();
   await fetch(`https://docs.googleapis.com/v1/documents/${doc.documentId}:batchUpdate`,{method:"POST",headers:H,body:JSON.stringify({requests:[{insertText:{location:{index:1},text:lines.join("\n")}}]})});
   return Response.json({url:`https://docs.google.com/document/d/${doc.documentId}/edit`});}
  if(target==="drive"){
   const pdf=makePdf(lines);const boundary="thawlo"+Date.now();
   const body=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({name:`thawlo-report-${new Date().toISOString().slice(0,10)}.pdf`,mimeType:"application/pdf"})}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`),pdf,Buffer.from(`\r\n--${boundary}--`)]);
   const up=await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink",{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":`multipart/related; boundary=${boundary}`},body:new Uint8Array(body)});
   if(!up.ok)throw new Error("drive upload");const f=await up.json();return Response.json({url:f.webViewLink});}
  return Response.json({error:"Unknown target."},{status:400});
 }catch{return Response.json({error:"Google export failed. Reconnect Google and try again."},{status:502});}}
