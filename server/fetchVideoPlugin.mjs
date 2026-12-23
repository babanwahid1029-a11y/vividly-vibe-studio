import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, createReadStream, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function isPrivateOrLocalHost(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h === "::1" ||
    h === "0.0.0.0"
  ) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m172 = /^172\.(\d+)\./.exec(h);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  if (/^(fc|fd|fe80)/i.test(h)) return true;
  return false;
}

/**
 * Supports any public HTTP(S) social media or video link handled by yt-dlp
 * (TikTok, Snapchat, Instagram, YouTube, YouTube Shorts, YouTube Kids,
 * Reddit, X/Twitter, Facebook, Twitch, Pinterest, Vimeo, and 1,000+ others).
 */
export function isSupportedUrl(raw) {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    if (!u.hostname || !u.hostname.includes(".")) return false;
    if (isPrivateOrLocalHost(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function resolveYtDlp() {
  const local = join(root, "tools", process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp");
  return existsSync(local) ? local : "yt-dlp";
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(data));
}

function friendlyYtDlpError(stderr) {
  const s = stderr || "";
  if (/private video|login required|sign in|cookies/i.test(s)) {
    return "This video is private or requires signing in, so it cannot be fetched automatically.";
  }
  if (/unavailable|removed|deleted|does not exist|404/i.test(s)) {
    return "That video could not be found — it may have been removed or the link is broken.";
  }
  if (/file is larger than max-filesize/i.test(s)) {
    return "That video is larger than 250 MB. Please try a shorter clip.";
  }
  if (/Unsupported URL/i.test(s)) {
    return "That link does not point to a supported social media or video page.";
  }
  const lastLine = s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .pop();
  return lastLine ? `Could not fetch video: ${lastLine.replace(/^ERROR:\s*/i, "")}` : "Could not fetch that video link. Please check the URL and try again.";
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 16384) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(raw));
    req.on("error", reject);
  });
}

function attachMiddleware(middlewares) {
  middlewares.use("/api/fetch-video", async (req, res) => {
    if (req.method !== "POST") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }

    let url = "";
    try {
      const body = JSON.parse((await readBody(req)) || "{}");
      url = typeof body.url === "string" ? body.url.trim() : "";
    } catch {
      return sendJson(res, 400, { error: "Invalid request payload." });
    }

    if (!url || !isSupportedUrl(url)) {
      return sendJson(res, 400, {
        error: "Please paste a valid social media video link (YouTube, TikTok, Instagram, Snapchat, Reddit, X, etc.).",
      });
    }

    const workDir = mkdtempSync(join(tmpdir(), "rsm-fetch-"));
    const cleanup = () => {
      try {
        rmSync(workDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    };

    const bin = resolveYtDlp();
    const args = [
      "--no-playlist",
      "--no-warnings",
      "--max-filesize", "250M",
      "--socket-timeout", "20",
      "--retries", "2",
      ...(ffmpegPath && existsSync(ffmpegPath) ? ["--ffmpeg-location", ffmpegPath] : []),
      "-f", "bv*[ext=mp4][vcodec^=avc1]+ba[ext=m4a]/b[ext=mp4][vcodec^=avc1]/bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b",
      "--merge-output-format", "mp4",
      "--print-to-file", "title", join(workDir, "title.txt"),
      "-o", join(workDir, "video.%(ext)s"),
      url,
    ];

    let stderr = "";
    let child;
    try {
      child = spawn(bin, args, { windowsHide: true });
    } catch (err) {
      cleanup();
      return sendJson(res, 500, { error: `Could not start yt-dlp: ${err instanceof Error ? err.message : String(err)}` });
    }

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    }, 90_000);

    req.on("close", () => {
      if (!res.writableEnded) {
        try {
          child.kill();
        } catch {
          /* ignore */
        }
      }
    });

    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });

    const exitCode = await new Promise((resolve) => {
      child.on("error", () => resolve(-1));
      child.on("close", (code) => resolve(code ?? -1));
    });
    clearTimeout(timer);

    if (exitCode !== 0) {
      cleanup();
      return sendJson(res, 422, { error: friendlyYtDlpError(stderr) });
    }

    const files = readdirSync(workDir).filter((f) => f !== "title.txt" && !f.endsWith(".part"));
    if (!files.length) {
      cleanup();
      return sendJson(res, 422, { error: "No video file was returned for that link." });
    }

    const videoFile = join(workDir, files[0]);
    const ext = extname(files[0]).toLowerCase() || ".mp4";
    const mime = ext === ".webm" ? "video/webm" : ext === ".mov" ? "video/quicktime" : "video/mp4";
    let title = "";
    const titlePath = join(workDir, "title.txt");
    if (existsSync(titlePath)) {
      title = readFileSync(titlePath, "utf8").trim().split(/\r?\n/)[0] || "";
    }
    const safeSlug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 50) || "imported-clip";
    const fileName = `${safeSlug}${ext}`;
    const size = statSync(videoFile).size;

    res.statusCode = 200;
    res.setHeader("Content-Type", mime);
    res.setHeader("Content-Length", String(size));
    res.setHeader("X-Video-Filename", encodeURIComponent(fileName));
    if (title) res.setHeader("X-Video-Title", encodeURIComponent(title));
    res.setHeader("Cache-Control", "no-store");

    const stream = createReadStream(videoFile);
    stream.on("end", cleanup);
    stream.on("error", () => {
      cleanup();
      if (!res.headersSent) sendJson(res, 500, { error: "Failed to stream downloaded video." });
      else res.destroy();
    });
    res.on("close", cleanup);
    stream.pipe(res);
  });
}

export function fetchVideoPlugin() {
  return {
    name: "ranking-shorts-fetch-video",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}
