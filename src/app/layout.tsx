import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AudioUnlock } from "@/components/AudioUnlock";

export const metadata: Metadata = {
  title: "Kotovira",
  description: "通勤のすき間時間に、AIとの実践会話で話せる英語を身につける",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Kotovira", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#2b45f5" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+JP:wght@400;500;700;900&display=swap" rel="stylesheet" />
      </head>
      <body><AudioUnlock /><div className="shell">{children}</div></body>
    </html>
  );
}
