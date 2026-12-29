"use client";
import { useState } from "react";

type Result = {
  valid: boolean; code?: string; percentOff?: number; plan?: string;
  priceBefore?: number; priceAfter?: number; note?: string; error?: string;
};

function withOffer(url: string, code: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set("offer_code", code);
    return u.toString();
  } catch { return url; }
}

export default function PromoBox({ foundingUrl, monthlyUrl }: { foundingUrl: string; monthlyUrl: string }) {
  const [code, setCode] = useState("");
  const [plan, setPlan] = useState<"founding" | "monthly">("founding");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function apply() {
    const clean = code.trim().toUpperCase();
    if (!clean || busy) return;
    setBusy(true); setResult(null);
    try {
      const res = await fetch("/api/promo", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: clean, plan }),
      });
      setResult((await res.json()) as Result);
    } catch {
      setResult({ valid: false, error: "Could not check that code. Try again in a minute." });
    } finally { setBusy(false); }
  }

  const checkout = result?.valid && result.code
    ? withOffer(plan === "founding" ? foundingUrl : monthlyUrl, result.code)
    : null;

  return (
    <div className="promo-box">
      <span className="mono c-amber">Have a promo code?</span>
      <div className="promo-row">
        <label className="sr-only" htmlFor="promo-code">Promo code</label>
        <input id="promo-code" value={code} maxLength={32} autoComplete="off" spellCheck={false}
          placeholder="Enter code" onChange={(e) => setCode(e.target.value.toUpperCase())}
          onKeyDown={(e) => { if (e.key === "Enter") apply(); }} />
        <label className="sr-only" htmlFor="promo-plan">Plan</label>
        <select id="promo-plan" value={plan} onChange={(e) => setPlan(e.target.value as "founding" | "monthly")}>
          <option value="founding">Founding $49 once</option>
          <option value="monthly">Monthly $9.99</option>
        </select>
        <button className="btn btn-ghost" type="button" onClick={apply} disabled={busy || !code.trim()}>
          {busy ? "Checking..." : "Apply"}
        </button>
      </div>
      {result && !result.valid && <p className="promo-msg promo-bad" role="status">{result.error || "That code does not work for this plan."}</p>}
      {result?.valid && (
        <div className="promo-msg promo-good" role="status">
          <p><strong>{result.percentOff}% off applied.</strong> ${result.priceBefore?.toFixed(2)} → <strong>${result.priceAfter?.toFixed(2)}</strong>{plan === "monthly" ? "/month" : " once"}</p>
          <p>{result.note}</p>
          {checkout && <a className="btn btn-primary" href={checkout} onClick={() => { try { navigator.sendBeacon("/api/promo", new Blob([JSON.stringify({ code: result.code, plan, action: "click" })], { type: "application/json" })); } catch { /* tracking only */ } }}>Continue to Gumroad checkout</a>}
        </div>
      )}
      <p className="microcopy">Checkout is on Gumroad. A card is required there while any amount is due. No access is given by a code alone.</p>
    </div>
  );
}
