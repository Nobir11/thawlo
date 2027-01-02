"use client";
import { useEffect, useRef, useState } from "react";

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

/** Checkout button for one plan + a quiet inline promo link inside the card.
 *  No big promo box: click "Have a promo code?", type, Apply, and this
 *  plan's checkout button carries the code to Gumroad. */
export default function PricingPromo({
  plan, checkoutUrl, label, primary = false,
}: {
  plan: "monthly" | "founding";
  checkoutUrl: string;
  label: string;
  primary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Visit-offer Claim pre-fills both plan cards so applying is one click.
  useEffect(() => {
    const onClaim = (e: Event) => {
      const detail = (e as CustomEvent<{ code?: string }>).detail;
      if (detail?.code) {
        setCode(String(detail.code).trim().toUpperCase().slice(0, 32));
        setResult(null);
        setOpen(true);
      }
    };
    window.addEventListener("thawlo:claim-offer", onClaim);
    return () => window.removeEventListener("thawlo:claim-offer", onClaim);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus({ preventScroll: true });
  }, [open]);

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

  function remove() {
    setResult(null); setCode("");
    inputRef.current?.focus({ preventScroll: true });
  }

  const applied = Boolean(result?.valid && result.code);
  const href = applied ? withOffer(checkoutUrl, result!.code!) : checkoutUrl;
  const buttonLabel = applied && result?.priceAfter != null
    ? `${plan === "founding" ? "Get founding" : "Start monthly"} · $${result.priceAfter.toFixed(2)}${plan === "monthly" ? "/month" : " once"}`
    : label;

  return (
    <div className="plan-checkout">
      <a
        className={`btn ${primary ? "btn-primary" : "btn-ghost"}`}
        href={href}
        onClick={() => {
          if (!applied) return;
          try { navigator.sendBeacon("/api/promo", new Blob([JSON.stringify({ code: result!.code, plan, action: "click" })], { type: "application/json" })); } catch { /* tracking only */ }
        }}
      >
        {buttonLabel}
      </a>
      {!open && !applied && (
        <button type="button" className="promo-link" onClick={() => setOpen(true)} aria-expanded={false}>
          Have a promo code?
        </button>
      )}
      <div className={`promo-expand${open || applied ? " open" : ""}`} aria-hidden={!open && !applied}>
        <div className="promo-expand-inner">
          {applied ? (
            <p className="promo-applied" role="status">
              <span><strong>{result!.percentOff}% off applied.</strong>{" "}
                ${result!.priceBefore?.toFixed(2)} → <strong>${result!.priceAfter?.toFixed(2)}</strong>
                {plan === "monthly" ? "/month" : " once"}</span>
              <button type="button" className="promo-remove" onClick={remove}>Remove</button>
            </p>
          ) : (
            <>
              <div className="promo-inline">
                <label className="sr-only" htmlFor={`promo-${plan}`}>Promo code for {plan}</label>
                <input
                  id={`promo-${plan}`} ref={inputRef} value={code} maxLength={32}
                  autoComplete="off" spellCheck={false} placeholder="Enter code"
                  onChange={(e) => { setCode(e.target.value.toUpperCase()); setResult(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") apply(); }}
                />
                <button type="button" className="promo-apply" onClick={apply} disabled={busy || !code.trim()}>
                  {busy ? "Checking…" : "Apply"}
                </button>
              </div>
              {result && !result.valid && (
                <p className="promo-error" role="status">{result.error || "That code does not work for this plan."}</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
