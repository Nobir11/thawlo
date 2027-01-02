"use client";
import { useEffect, useState } from "react";

export type OfferVariant = { percent: string; code: string; message: string };

/** Admin-controlled visit offer. Default OFF in settings; nothing shows
 *  until the owner turns it on and writes a message in thawlo-admin.
 *
 *  Visit counting: localStorage count, incremented once per browser
 *  session (sessionStorage guard), so reloads in the same session do
 *  not inflate the count. Visit 1 uses the first-visit message, visit 2
 *  the second-visit message, visit 3+ reuses the second-visit message
 *  as the returning-visitor offer (only if it is set). Shows at most
 *  once per session; closing hides it for that session. */
export default function VisitOffer({
  on, first, second, delaySec,
}: {
  on: boolean;
  first: OfferVariant;
  second: OfferVariant;
  delaySec: number;
}) {
  const [variant, setVariant] = useState<OfferVariant | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (sessionStorage.getItem("thawlo_offer_closed") === "1") return;
      if (sessionStorage.getItem("thawlo_offer_shown") === "1") return;
      let count = Number(localStorage.getItem("thawlo_visit_count") || "0");
      if (!Number.isFinite(count) || count < 0) count = 0;
      if (sessionStorage.getItem("thawlo_visit_counted") !== "1") {
        count += 1;
        localStorage.setItem("thawlo_visit_count", String(count));
        sessionStorage.setItem("thawlo_visit_counted", "1");
      }
      if (count < 1) count = 1;
      const chosen = count === 1 ? first : second;
      if (!chosen.message.trim()) return;
      timer = setTimeout(() => {
        try { sessionStorage.setItem("thawlo_offer_shown", "1"); } catch { /* private mode */ }
        setVariant(chosen);
        // Next frame so the slide/fade transition runs.
        requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)));
      }, Math.max(0, delaySec) * 1000);
    } catch { /* storage blocked: show nothing rather than guess */ }
    return () => { if (timer) clearTimeout(timer); };
    // Settings are fixed for this page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  if (!variant) return null;

  const percent = Math.round(Number(variant.percent));
  const showPercent = Number.isFinite(percent) && percent >= 1 && percent <= 99;
  const code = variant.code.trim().toUpperCase();

  function close() {
    try { sessionStorage.setItem("thawlo_offer_closed", "1"); } catch { /* ignore */ }
    setVisible(false);
    setTimeout(() => setVariant(null), 320);
  }

  function claim() {
    try { sessionStorage.setItem("thawlo_offer_closed", "1"); } catch { /* ignore */ }
    setVisible(false);
    setTimeout(() => setVariant(null), 320);
    document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (code) {
      // Let the scroll start, then pre-fill + expand promo in both plan cards.
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("thawlo:claim-offer", { detail: { code } }));
      }, 450);
    }
  }

  return (
    <aside className={`visit-offer${visible ? " show" : ""}`} role="complementary" aria-label="Special offer">
      <button type="button" className="visit-offer-close" onClick={close} aria-label="Close offer">×</button>
      {showPercent && <span className="visit-offer-badge">{percent}% off</span>}
      <p className="visit-offer-msg">{variant.message.trim()}</p>
      {code && <p className="visit-offer-code">Code: <strong>{code}</strong></p>}
      <button type="button" className="btn btn-primary visit-offer-claim" onClick={claim}>
        {code ? "Claim this offer" : "See pricing"}
      </button>
    </aside>
  );
}
