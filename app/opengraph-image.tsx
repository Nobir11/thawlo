import { ImageResponse } from "next/og";

export const alt = "Thawlo logo";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Facebook/OG share image: main Thawlo logo only, bold and clear,
// white background, no black clutter, no extra text.
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff" }}>
        <svg width="540" height="540" viewBox="0 0 64 64">
          <rect width="64" height="64" rx="14" fill="#EEF2FF" />
          <path d="M14 12h36a6 6 0 0 1 6 6v22a6 6 0 0 1-6 6H30l-12 10v-10h-4a6 6 0 0 1-6-6V18a6 6 0 0 1 6-6z" fill="none" stroke="#4F46E5" strokeWidth="5.4" strokeLinejoin="round" />
          <path d="M20 29h18" fill="none" stroke="#0E7490" strokeWidth="5.4" strokeLinecap="round" />
          <path d="M32 23l6 6-6 6" fill="none" stroke="#7C3AED" strokeWidth="5.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
