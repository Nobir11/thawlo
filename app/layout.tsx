import type { Metadata } from "next";
import { Archivo, Instrument_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const display = Archivo({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["600", "700", "800"],
});
const body = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-body",
  weight: ["400", "500", "600", "700"],
});
const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500"],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://thawlo.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Thawlo — Revive ghosted leads and stalled deals",
  description:
    "Paste a silent DM or email thread. Get the stall diagnosis, thaw score, and 3 messages that restart it. Free diagnosis, 7-day trial, no card.",
  keywords: [
    "ghosted lead follow up", "revive stalled deals", "client went silent",
    "follow up message generator", "freelancer client revival",
    "proposal follow up", "warm lead reactivation",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    title: "Thawlo — Your silent leads aren't dead. They're frozen.",
    description: "Paste the thread. Get the diagnosis, score, and 3 messages that restart it. Free diagnosis, 7-day trial.",
    type: "website",
    url: siteUrl,
    siteName: "Thawlo",
  },
  twitter: {
    card: "summary_large_image",
    title: "Thawlo — Revive ghosted leads",
    description: "Silent lead? Paste the thread, get the revival plan. Free diagnosis, 7-day trial, no card.",
  },
  robots: { index: true, follow: true },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Thawlo",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description:
    "AI agent that revives ghosted warm leads: stall diagnosis, thaw score, 3-touch revival sequence, re-entry asset, objection replies. Manual send only.",
  offers: [
    { "@type": "Offer", name: "7-day free trial", price: "0", priceCurrency: "USD" },
    { "@type": "Offer", name: "14-day sprint", price: "29", priceCurrency: "USD" },
    { "@type": "Offer", name: "Founding lifetime", price: "49", priceCurrency: "USD" },
    { "@type": "Offer", name: "Monthly", price: "19", priceCurrency: "USD" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${body.variable} ${mono.variable}`}><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />{children}</body>
    </html>
  );
}
