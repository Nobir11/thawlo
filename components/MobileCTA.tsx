"use client";

import { useEffect, useState } from "react";

/** Sticky bottom CTA: appears after the hero, hides while the demo or
 *  pricing CTAs are on screen so two primaries never stack. */
export default function MobileCTA({ freeCheckOn = true }: { freeCheckOn?: boolean }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const update = () => {
      const pastHero = window.scrollY > 560;
      const inView = (id: string) => {
        const el = document.getElementById(id);
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        return rect.top < window.innerHeight && rect.bottom > 0;
      };
      setShow(pastHero && !inView("demo") && !inView("pricing"));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div className={`mobile-cta${show ? " show" : ""}`}>
      <a className="btn btn-primary" href="#demo">{freeCheckOn ? "Check my silent client, free" : "Check my silent client"}</a>
    </div>
  );
}
