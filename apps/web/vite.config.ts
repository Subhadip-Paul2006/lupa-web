import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const server = process.env.LUPA_SERVER ?? "http://127.0.0.1:7500";

export default defineConfig({
  plugins: [react()],
  base: "./",
  build: { outDir: "dist", assetsDir: "assets" },
  server: { port: 8080, proxy: Object.fromEntries(["/session", "/me", "/apps", "/probes", "/events", "/source", "/describe", "/classes", "/discover", "/requests", "/replay", "/people", "/audit", "/settings"].map((p) => [p, server])) },
  test: { environment: "jsdom" }
});
