// Copies the FFmpeg WebAssembly cores into /public so they are served locally
// (no CDN, works offline). Runs automatically before `dev` and `build`.
import { cpSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const targets = [
  { from: "node_modules/@ffmpeg/core/dist/esm", to: "public/ffmpeg/st", files: ["ffmpeg-core.js", "ffmpeg-core.wasm"] },
  { from: "node_modules/@ffmpeg/core-mt/dist/esm", to: "public/ffmpeg/mt", files: ["ffmpeg-core.js", "ffmpeg-core.wasm", "ffmpeg-core.worker.js"] },
];

for (const t of targets) {
  const dest = join(root, t.to);
  mkdirSync(dest, { recursive: true });
  for (const f of t.files) {
    const src = join(root, t.from, f);
    if (!existsSync(src)) throw new Error(`Missing ${src}. Run npm install first.`);
    cpSync(src, join(dest, f));
  }
}
console.log("FFmpeg cores copied to public/ffmpeg");
