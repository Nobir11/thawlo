import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

// Bold main logo only, readable at favicon size.
export default function Icon() {
  return new ImageResponse(
    (
      <svg width="512" height="512" viewBox="0 0 64 64">
        <rect width="64" height="64" rx="14" fill="#4F46E5" />
        <path d="M19 40v14l17-14z" fill="#ffffff" />
        <rect x="9" y="8" width="46" height="35" rx="10" fill="#ffffff" />
        <path d="M21 25.5h19m0 0-7.5-7.5M40 25.5l-7.5 7.5" fill="none" stroke="#4F46E5" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
    { ...size },
  );
}
