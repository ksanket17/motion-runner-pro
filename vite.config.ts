import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath, URL } from "node:url";

// BASE lets you host under a sub-path (e.g. GitHub Pages: BASE=/motion-runner-pro/).
const base = process.env.BASE ?? "/";

export default defineConfig({
  base,
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: { host: true, port: 5173 },
  build: { target: "es2020", chunkSizeWarningLimit: 1200 },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: ["favicon.svg", "icons/apple-touch-icon.png"],
      manifest: {
        name: "Motion Runner Pro",
        short_name: "Motion Runner",
        description: "Jump, duck and lean through a night-time lane runner, using your body as the controller.",
        id: base,
        start_url: base,
        scope: base,
        display: "fullscreen",
        display_override: ["fullscreen", "standalone"],
        orientation: "any",
        background_color: "#07090d",
        theme_color: "#07090d",
        categories: ["games", "health", "fitness"],
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,jpg,woff2,wasm}"],
        // The MediaPipe WASM is large; precache it explicitly.
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        additionalManifestEntries: [],
        globIgnores: ["**/mediapipe/*nosimd*"],
        runtimeCaching: [
          {
            // Pose model: fetched once from Google, then served offline.
            urlPattern: ({ url }) => url.pathname.endsWith(".task"),
            handler: "CacheFirst",
            options: {
              cacheName: "pose-model",
              expiration: { maxEntries: 4, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes("/mediapipe/"),
            handler: "CacheFirst",
            options: { cacheName: "mediapipe-runtime", cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
});
