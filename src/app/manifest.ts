import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kotovira", short_name: "Kotovira", description: "AIとの実践会話で話せる英語へ",
    start_url: "/", display: "standalone", background_color: "#ffffff", theme_color: "#2b45f5", lang: "ja",
    icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
  };
}
