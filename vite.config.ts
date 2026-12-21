import { ocrAsset } from "./src/sim/ocrAsset.ts";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  base: "/helios-solar/",
  plugins: [react(), ocrAsset()],
  worker: { format: "es" },
  build: { target: "es2022" },
  server: { fs: { strict: true } },
});
