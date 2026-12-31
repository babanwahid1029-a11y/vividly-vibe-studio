import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fetchVideoPlugin } from "./server/fetchVideoPlugin.mjs";
import { autopilotPlugin } from "./server/autopilotPlugin.mjs";

// Cross-origin isolation enables SharedArrayBuffer, which the multi-threaded
// FFmpeg core needs. Without it the app falls back to the single-threaded core.
const isolationHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), fetchVideoPlugin(), autopilotPlugin()],
  optimizeDeps: { exclude: ["@ffmpeg/ffmpeg", "@ffmpeg/util"] },
  server: {
    headers: isolationHeaders,
    port: 5173,
    watch: {
      ignored: ["**/.autopilot/**", "**/test-output/**", "**/tools/**", "**/public/ffmpeg/**", "**/dist/**"],
    },
  },
  preview: { headers: isolationHeaders, port: 4173 },
});
