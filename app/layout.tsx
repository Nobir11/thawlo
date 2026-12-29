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

export const metadata: Metadata = {
  title: "Thawlo — Revive ghosted leads",
  description:
    "Paste a silent DM or email thread. Get the stall diagnosis, thaw score, and 3 messages that restart it. Free diagnosis, no sign-up.",
  openGraph: {
    title: "Thawlo — Your silent leads aren't dead. They're frozen.",
    description: "Paste the thread. Get the diagnosis, score, and 3 messages that restart it.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${body.variable} ${mono.variable}`}>{children}</body>
    </html>
  );
}
