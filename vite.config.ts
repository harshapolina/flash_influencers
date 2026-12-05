import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// The admin console is website-only. The mobile app build (ORBITLY_TARGET=app, used by
// `npm run cap:sync`) leaves admin.html and its code out, so the app never ships it.
const isAppBuild = process.env.ORBITLY_TARGET === "app";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        ...(isAppBuild ? {} : { admin: path.resolve(__dirname, "admin.html") }),
      },
    },
  },
  // Optional: VITE_SCAN_ENTRIES=admin.html limits the dependency pre-scan to one page.
  optimizeDeps: process.env.VITE_SCAN_ENTRIES ? { entries: process.env.VITE_SCAN_ENTRIES.split(",") } : undefined,
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    host: true,
    port: 5173,
    watch: {
      // The project lives in an iCloud-synced folder: watching evicted files blocks the
      // dev server, and the web app never needs these folders anyway.
      ignored: [
        "**/node_modules.icloud-stalled/**",
        "**/node_modules 2/**",
        "**/server/**",
        "**/android/**",
        "**/.git/**",
        "**/dist/**",
      ],
    },
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
      "/ws": {
        target: "ws://localhost:3001",
        ws: true,
        changeOrigin: true,
      },
    },
  },
});

