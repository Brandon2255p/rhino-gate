import type { Metadata } from "next";
import "@fontsource/work-sans/400.css";
import "@fontsource/work-sans/500.css";
import "@fontsource/work-sans/600.css";
import "@fontsource/dm-serif-display/400.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://rhino-gate.com"),
  title: { default: "Rhino Gate", template: "%s · Rhino Gate" },
  description: "Senior human review of AI-written code for founders. Proudly South African.",
  openGraph: { siteName: "Rhino Gate", locale: "en_ZA", type: "website" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-ZA">
      <body className="min-h-dvh bg-sand text-ink">{children}</body>
    </html>
  );
}
