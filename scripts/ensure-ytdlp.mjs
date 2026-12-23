// Downloads the official standalone yt-dlp binary into tools/ if missing.
// Free, open-source, runs locally with zero paid APIs.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const isWin = process.platform === "win32";
const binName = isWin ? "yt-dlp.exe" : process.platform === "darwin" ? "yt-dlp_macos" : "yt-dlp";
const destDir = join(root, "tools");
const dest = join(destDir, isWin ? "yt-dlp.exe" : "yt-dlp");

if (existsSync(dest)) {
  console.log("yt-dlp already present at", dest);
  process.exit(0);
}

mkdirSync(destDir, { recursive: true });
const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${binName}`;
console.log("Downloading yt-dlp from", url);
const res = await fetch(url, { redirect: "follow" });
if (!res.ok) throw new Error(`Failed to download yt-dlp: HTTP ${res.status}`);
const buf = Buffer.from(await res.arrayBuffer());
writeFileSync(dest, buf, { mode: 0o755 });
console.log(`Saved yt-dlp (${(buf.length / 1024 / 1024).toFixed(1)} MB) to ${dest}`);
