import { listCrm } from "@/lib/crm";
export async function getReportData(userId:string,email:string){
 const {clients,followups}=await listCrm(userId);
 let revivals:any[]=[];
 try{const r=await fetch(`${process.env.SUPABASE_URL}/rest/v1/revivals?user_id=eq.${userId}&select=*&order=created_at.desc&limit=100`,{headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY!,Authorization:`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`},cache:"no-store"}); if(r.ok) revivals=await r.json();}catch{}
 return {email,clients,followups,revivals,generatedAt:new Date().toISOString()};
}
export function reportLines(d:any):string[]{
 const active=d.clients.filter((c:any)=>!["won","lost"].includes(c.stage));
 const pipeline=active.reduce((s:number,c:any)=>s+(Number(c.deal_value)||0),0);
 const L=[`Thawlo Client Report`,`${d.email} · ${d.generatedAt.slice(0,10)}`,"",
 `Clients: ${d.clients.length}   Active: ${active.length}   Pipeline: $${pipeline.toLocaleString()}   Follow-ups pending: ${d.followups.filter((f:any)=>f.status==="pending").length}   Silent clients checked: ${d.revivals.length}`,"","CLIENTS"];
 if(!d.clients.length)L.push("No clients yet.");
 for(const c of d.clients)L.push(`${c.name}${c.company?" · "+c.company:""} — ${c.stage}${c.deal_value?" · $"+c.deal_value:""}${c.next_followup_at?" · next "+String(c.next_followup_at).slice(0,10):""}`,...(c.notes?["  "+c.notes]:""));
 L.push("","PENDING FOLLOW-UPS");
 const p=d.followups.filter((f:any)=>f.status==="pending");
 if(!p.length)L.push("Nothing pending.");
 for(const f of p)L.push(`${String(f.due_at).slice(0,10)} — ${f.title} (${f.channel})`);
 L.push("","SILENT CLIENT CHECKS");
 if(!d.revivals.length)L.push("No checks yet.");
 for(const r of d.revivals)L.push(`${String(r.created_at).slice(0,10)} — score ${r.score} · ${r.verdict||""} · ${r.status||""}`);
 L.push("","Made with Thawlo — client went silent? Get a reply.");
 return L;
}
const esc=(s:string)=>s.replace(/[^\x20-\x7E]/g,"-").replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)");
export function makePdf(lines:string[]):Buffer{
 const per=42,pages:string[][]=[];for(let i=0;i<lines.length;i+=per)pages.push(lines.slice(i,i+per));
 const objs:string[]=[];const add=(s:string)=>{objs.push(s);return objs.length};
 const font=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
 const bold=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
 const pageIds:number[]=[];
 for(const page of pages){
  let c="0.04 0.05 0.07 rg 0 742 612 50 re f\n1 0.36 0.11 rg 0 738 612 4 re f\n";
  page.forEach((line,i)=>{const y=712-i*16;const title=i===0&&page===pages[0];const head=/^(CLIENTS|PENDING|SILENT)/.test(line);
   c+=`${title?"1 1 1":head?"1 0.36 0.11":"0.1 0.1 0.12"} rg BT /${title||head?"F2":"F1"} ${title?22:head?13:11} Tf 48 ${title?758:y} Td (${esc(line.slice(0,95))}) Tj ET\n`;});
  const stream=add(`<< /Length ${Buffer.byteLength(c)} >>\nstream\n${c}endstream`);
  pageIds.push(add(`<< /Type /Page /Parent PAGES /MediaBox [0 0 612 792] /Contents ${stream} 0 R /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> >> >>`));
 }
 const pagesId=add(`<< /Type /Pages /Kids [${pageIds.map(id=>id+" 0 R").join(" ")}] /Count ${pageIds.length} >>`);
 const catalog=add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
 let out="%PDF-1.4\n";const offsets=[0];
 objs.forEach((o,i)=>{offsets.push(Buffer.byteLength(out));out+=`${i+1} 0 obj\n${o.replace("PAGES",pagesId+" 0 R")}\nendobj\n`;});
 const xref=Buffer.byteLength(out);
 out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(o=>String(o).padStart(10,"0")+" 00000 n ").join("\n")+`\ntrailer << /Size ${objs.length+1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
 return Buffer.from(out);
}
export function makeDoc(lines:string[]):string{
 const e=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;");
 return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>body{font-family:Calibri;color:#111}h1{color:#ff5c1c}</style></head><body>${lines.map((l,i)=>i===0?`<h1>${e(l)}</h1>`:`<p>${e(l)||"&nbsp;"}</p>`).join("")}</body></html>`;
}
