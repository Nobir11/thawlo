import type { Metadata } from "next";
import { Fraunces, Manrope, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const display = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["600", "700"],
  display: "swap",
});
const body = Manrope({
  subsets: ["latin"],
  variable: "--font-body",
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});
const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["500"],
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://thawlo.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Thawlo — Client went silent? Get a reply", template: "%s · Thawlo" },
  description:
    "Client stopped replying? Paste the chat. See why they went silent, your chance of a reply, and 3 follow-up messages to bring the client back. First check free. 7-day trial, no card.",
  keywords: [
    "client went silent", "client stopped replying", "no reply from client",
    "follow up message", "ghosted by client", "bring client back",
    "proposal no reply", "lost client",
  ],
  alternates: { canonical: "/" },
  icons: {
    icon: [
      { url: "/favicon.svg?v=5", type: "image/svg+xml" },
      { url: "/icon?v=5", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-icon?v=5", type: "image/png", sizes: "180x180" }],
    shortcut: ["/favicon.svg?v=5"],
  },
  openGraph: {
    title: "Thawlo — Client went silent? Get a reply.",
    description: "Paste the chat. See why they stopped replying. Get 3 follow-up messages. First check free, 7-day trial.",
    type: "website",
    url: siteUrl,
    siteName: "Thawlo",
    images: [{ url: "/opengraph-image?v=1", width: 1200, height: 630, alt: "Thawlo logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Thawlo — Bring your silent client back",
    description: "Client went silent? Paste the chat, get 3 messages that get a reply. First check free, 7-day trial, no card.",
    images: ["/twitter-image?v=1"],
  },
  robots: { index: true, follow: true },
};

const faqLd = {"@context":"https://schema.org","@type":"FAQPage",mainEntity:[
["Client went silent, what should I send?","Paste the chat into Thawlo. It shows why they stopped replying, your reply chance, and 3 follow-up messages for today, day 3 and day 8. You send them yourself."],
["Is the first check free?","Yes. One full check free, no sign-up. After that, sign in for a 7-day free trial with no card, Monthly $9.99, or Founding $49 once."],
["Will Thawlo spam my clients?","No. Thawlo never sends anything. It writes short messages and you decide what to send."],
["Who is Thawlo for?","Freelancers, coaches, consultants, agencies and professionals whose client liked the offer, heard the price, then stopped replying."],
].map(([q,a])=>({"@type":"Question",name:q,acceptedAnswer:{"@type":"Answer",text:a}}))};
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Thawlo",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description:
    "Thawlo helps freelancers, coaches, consultants, agencies and professionals bring back a client who went silent. Paste the chat, see why they stopped replying, get your chance of a reply and 3 follow-up messages. You send every message yourself.",
  offers: [
    { "@type": "Offer", name: "7-day free trial", price: "0", priceCurrency: "USD" },
    { "@type": "Offer", name: "Founding lifetime", price: "49", priceCurrency: "USD" },
    { "@type": "Offer", name: "Monthly", price: "9.99", priceCurrency: "USD" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${body.variable} ${mono.variable}`}><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify([jsonLd, faqLd]) }} />{children}</body>
    </html>
  );
}
