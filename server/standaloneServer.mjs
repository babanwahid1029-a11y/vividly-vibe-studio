import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchVideoPlugin } from "./fetchVideoPlugin.mjs";
import { autopilotPlugin } from "./autopilotPlugin.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(root, "dist");
const publicDir = join(root, "public");
const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || "0.0.0.0";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

// Minimal connect-style middleware stack compatible with our Vite plugins
const routes = [];
const middlewares = {
  use(prefix, handler) {
    if (typeof prefix === "function") {
      routes.push({ prefix: "", handler: prefix });
    } else {
      routes.push({ prefix, handler });
    }
  },
};

// Attach both API & Autopilot scheduler plugins identically to Vite
fetchVideoPlugin().configureServer({ middlewares });
autopilotPlugin().configureServer({ middlewares });

function setIsolationHeaders(res) {
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  const cleanRel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");

  // Check dist/ first, then public/
  const candidates = [
    resolve(distDir, cleanRel),
    resolve(publicDir, cleanRel),
    resolve(distDir, "index.html"),
  ];

  let target = null;
  for (const c of candidates) {
    const allowed = c.startsWith(resolve(distDir)) || c.startsWith(resolve(publicDir));
    if (allowed && existsSync(c) && statSync(c).isFile()) {
      target = c;
      break;
    }
  }

  if (!target) {
    res.statusCode = 404;
    res.end("Not found — run `npm run build` first.");
    return;
  }

  const ext = extname(target).toLowerCase();
  setIsolationHeaders(res);
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
  res.setHeader("Content-Length", String(statSync(target).size));
  if (ext === ".html") res.setHeader("Cache-Control", "no-store");
  else res.setHeader("Cache-Control", "public, max-age=3600");

  if (req.method === "HEAD") {
    res.statusCode = 200;
    res.end();
    return;
  }
  res.statusCode = 200;
  createReadStream(target).pipe(res);
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Video-Filename, X-Voice-Filename");
  res.setHeader("Access-Control-Expose-Headers", "X-TTS-Engine, X-TTS-Voice");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
}

const server = createServer((req, res) => {
  const originalUrl = req.url || "/";
  const pathOnly = originalUrl.split("?")[0];

  if (pathOnly.startsWith("/api/")) {
    setCorsHeaders(req, res);
    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }
  }

  for (const r of routes) {
    if (!r.prefix) continue;
    const isExact = pathOnly === r.prefix;
    const isPrefixMatch = r.prefix.endsWith("/")
      ? pathOnly.startsWith(r.prefix)
      : pathOnly.startsWith(`${r.prefix}/`);

    if (isExact || isPrefixMatch) {
      // Strip mounted prefix just like Vite/Connect middleware
      req.url = originalUrl.slice(r.prefix.length) || "/";
      try {
        const result = r.handler(req, res, () => {
          req.url = originalUrl;
          serveStatic(req, res);
        });
        if (result && typeof result.catch === "function") {
          result.catch((err) => {
            if (!res.headersSent) {
              res.statusCode = 500;
              res.setHeader("Content-Type", "application/json; charset=utf-8");
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
            }
          });
        }
      } catch (err) {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
        }
      }
      return;
    }
  }

  serveStatic(req, res);
});

server.listen(PORT, HOST, () => {
  console.log(`[Vividly Vibe Studio] Standalone 24/7 server running at http://localhost:${PORT}/`);
  console.log(`[Vividly Vibe Studio] Autopilot scheduler active independently of Antigravity.`);
});
