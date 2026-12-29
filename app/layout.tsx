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
  title: "Thawlo — Client went silent? Get a reply",
  description:
    "Client stopped replying? Paste the chat. See why they went silent, your chance of a reply, and 3 follow-up messages to bring the client back. First check free. 7-day trial, no card.",
  keywords: [
    "client went silent", "client stopped replying", "no reply from client",
    "follow up message", "ghosted by client", "bring client back",
    "proposal no reply", "lost client",
  ],
  alternates: { canonical: "/" },
  icons: {
    icon: [{ url: "/thawlo-logo.png", type: "image/png", sizes: "1600x1600" }],
    apple: [{ url: "/thawlo-logo.png", type: "image/png" }],
  },
  openGraph: {
    title: "Thawlo — Client went silent? Get a reply.",
    description: "Paste the chat. See why they stopped replying. Get 3 follow-up messages. First check free, 7-day trial.",
    type: "website",
    url: siteUrl,
    siteName: "Thawlo",
    images: [{ url: "/thawlo-logo.png", width: 1600, height: 1600, alt: "Thawlo logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Thawlo — Bring your silent client back",
    description: "Client went silent? Paste the chat, get 3 messages that get a reply. First check free, 7-day trial, no card.",
    images: ["/thawlo-logo.png"],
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
    "Thawlo helps freelancers, coaches and consultants bring back a client who went silent. Paste the chat, see why they stopped replying, get your chance of a reply and 3 follow-up messages. You send every message yourself.",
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
