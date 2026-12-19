import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// apps/mobile is a PWA, not a native app, so a farmer or field agent can
// install it and work fully offline without an app-store release cycle --
// see the README's "Why a PWA" section. It's structured so an Expo/React
// Native shell could later wrap the same @urban-living/core without changes.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico}"],
        // /install.html is a standalone page, not part of the SPA: don't let the offline fallback replace it.
        navigateFallbackDenylist: [/^\/install/],
      },
      includeAssets: ["favicon-32.png", "apple-touch-icon.png", "icon.svg"],
      manifest: {
        name: "Sulezeen",
        short_name: "Sulezeen",
        description: "Offline-capable produce capture for farmers and field agents.",
        id: "/",
        start_url: "/",
        scope: "/",
        theme_color: "#0f5c3a",
        background_color: "#ffffff",
        display: "standalone",
        orientation: "portrait",
        categories: ["business", "productivity"],
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
  server: { port: 5174 },
});
