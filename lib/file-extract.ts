/** Browser-only chat/CV file text extraction. Nothing is uploaded.
 * Supports TXT/MD, text-based PDF, and DOCX (Word/Google Docs export).
 * Hard caps guard against zip bombs and oversized documents. */
export const MAX_TEXT_FILE = 200_000;
export const MAX_DOC_FILE = 5_000_000;
const MAX_EXTRACTED = 60_000;
const MAX_INFLATED = 8_000_000;

async function inflate(data: Uint8Array, format: "deflate" | "deflate-raw", cap: number): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = []; let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) { await reader.cancel(); throw new Error("too-large"); }
    chunks.push(value);
  }
  const out = new Uint8Array(total); let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

function clean(text: string): string {
  return text.replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_EXTRACTED);
}
function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e[0] === "#") return String.fromCodePoint(parseInt(e.slice(e[1] === "x" || e[1] === "X" ? 2 : 1), e[1] === "x" || e[1] === "X" ? 16 : 10));
    return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()] || "";
  });
}

async function extractDocx(buf: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buf); const view = new DataView(buf);
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error("not-docx");
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not-docx");
  const count = view.getUint16(eocd + 10, true);
  if (count > 500) throw new Error("too-large");
  let p = view.getUint32(eocd + 16, true);
  const wanted = new Map<string, { method: number; size: number; offset: number }>();
  for (let n = 0; n < count && p + 46 <= bytes.length; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const offset = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.slice(p + 46, p + 46 + nameLen));
    if (/^word\/(document|header\d*|footer\d*)\.xml$/.test(name)) wanted.set(name, { method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  if (!wanted.has("word/document.xml")) throw new Error("not-docx");
  const parts: string[] = []; let inflatedTotal = 0;
  for (const name of [...wanted.keys()].sort()) {
    const e = wanted.get(name)!;
    if (e.size > MAX_DOC_FILE || e.offset + 30 > bytes.length || view.getUint32(e.offset, true) !== 0x04034b50) throw new Error("too-large");
    const start = e.offset + 30 + view.getUint16(e.offset + 26, true) + view.getUint16(e.offset + 28, true);
    const comp = bytes.slice(start, start + e.size);
    const raw = e.method === 0 ? comp : e.method === 8 ? await inflate(comp, "deflate-raw", MAX_INFLATED) : (() => { throw new Error("unsupported"); })();
    inflatedTotal += raw.length; if (inflatedTotal > MAX_INFLATED) throw new Error("too-large");
    const xml = new TextDecoder().decode(raw);
    parts.push(clean(decodeXml(xml
      .replace(/<w:tab[^>]*\/>/g, "\t").replace(/<w:br[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g, "$1")
      .replace(/<[^>]+>/g, ""))));
  }
  return clean(parts.join("\n"));
}

function pdfString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c !== "\\") { out += c; continue; }
    const n = raw[++i] || "";
    if ("nrtbf".includes(n)) out += ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" } as Record<string, string>)[n];
    else if (/[0-7]/.test(n)) { let oct = n; while (oct.length < 3 && /[0-7]/.test(raw[i + 1] || "")) oct += raw[++i]; out += String.fromCharCode(parseInt(oct, 8)); }
    else if (n !== "\n" && n !== "\r") out += n;
  }
  if (out.charCodeAt(0) === 0xfeff || (out.length > 1 && out.charCodeAt(1) === 0)) {
    let decoded = "";
    for (let i = out.charCodeAt(0) === 0xfeff ? 2 : 0; i + 1 < out.length; i += 2) decoded += String.fromCharCode((out.charCodeAt(i) << 8) | out.charCodeAt(i + 1));
    return decoded;
  }
  return out;
}
function pdfHex(hex: string): string {
  const cleanHex = hex.replace(/\s/g, ""); let s = "";
  for (let i = 0; i + 1 < cleanHex.length; i += 2) s += String.fromCharCode(parseInt(cleanHex.slice(i, i + 2), 16));
  return pdfString(s.replace(/\\/g, "\\\\"));
}
function pdfContentText(content: string): string {
  const pieces: string[] = [];
  const token = /\(((?:\\.|[^()\\])*)\)\s*(?:Tj|'|")|\[((?:[^\[\]]|\([^)]*\))*)\]\s*TJ|<([0-9a-fA-F\s]{4,})>\s*Tj|\b(T\*|Td|TD)\b/g;
  let m: RegExpExecArray | null;
  while ((m = token.exec(content))) {
    if (m[1] !== undefined) pieces.push(pdfString(m[1]));
    else if (m[2] !== undefined) {
      let line = ""; const inner = /\(((?:\\.|[^()\\])*)\)|<([0-9a-fA-F\s]{4,})>|(-?\d+(?:\.\d+)?)/g; let x: RegExpExecArray | null;
      while ((x = inner.exec(m[2]))) {
        if (x[1] !== undefined) line += pdfString(x[1]);
        else if (x[2] !== undefined) line += pdfHex(x[2]);
        else if (Number(x[3]) < -120) line += " ";
      }
      pieces.push(line);
    } else if (m[3] !== undefined) pieces.push(pdfHex(m[3]));
    else pieces.push("\n");
    if (pieces.join("").length > MAX_EXTRACTED) break;
  }
  return pieces.join("\n");
}

async function extractPdf(buf: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buf);
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 1024));
  if (!head.includes("%PDF-")) throw new Error("not-pdf");
  const latin = new TextDecoder("latin1").decode(bytes);
  const texts: string[] = []; let inflatedTotal = 0; let streams = 0;
  let at = 0;
  while (streams < 200) {
    const startMark = latin.indexOf("stream", at); if (startMark < 0) break;
    let start = startMark + 6;
    if (latin[start] === "\r") start++; if (latin[start] === "\n") start++;
    const end = latin.indexOf("endstream", start); if (end < 0) break;
    at = end + 9; streams++;
    let data = bytes.slice(start, end);
    while (data.length && (data[data.length - 1] === 10 || data[data.length - 1] === 13)) data = data.slice(0, -1);
    if (data.length > MAX_DOC_FILE) continue;
    let content = "";
    try { const raw = await inflate(data, "deflate", MAX_INFLATED); inflatedTotal += raw.length; content = new TextDecoder("latin1").decode(raw); }
    catch { try { const raw = await inflate(data, "deflate-raw", MAX_INFLATED); inflatedTotal += raw.length; content = new TextDecoder("latin1").decode(raw); } catch { content = new TextDecoder("latin1").decode(data); } }
    if (inflatedTotal > MAX_INFLATED) throw new Error("too-large");
    if (/\b(Tj|TJ)\b/.test(content)) texts.push(pdfContentText(content));
    if (texts.join("\n").length > MAX_EXTRACTED) break;
  }
  return clean(texts.join("\n"));
}

export async function extractFileText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  const isText = /\.(txt|md)$/.test(name) || file.type.startsWith("text/");
  const isPdf = name.endsWith(".pdf") || file.type === "application/pdf";
  const isDocx = name.endsWith(".docx") || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (!isText && !isPdf && !isDocx) throw new Error("unsupported");
  if (file.size > (isText ? MAX_TEXT_FILE : MAX_DOC_FILE)) throw new Error("too-large");
  if (isText) return clean(await file.text());
  const text = isPdf ? await extractPdf(await file.arrayBuffer()) : await extractDocx(await file.arrayBuffer());
  if (text.replace(/\s/g, "").length < 20) throw new Error("no-text");
  return text;
}
