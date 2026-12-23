# Vividly Vibe Studio — Ranking Shorts Maker & Autonomous Publisher

Create, edit, and automatically publish viral **YouTube Shorts** and **TikTok Normal Videos** (`1080 × 1920`).

## Features
- **Manual Studio**: Drag-and-drop clips or fetch links from any social platform (`yt-dlp`), add burned-in **subtitles** and **hashtags**, preview live, and 1-click publish to YouTube Shorts + Normal TikTok Video.
- **Zero-Input 3–6/Day Autopilot**: Strictly single-theme viral clip discovery (`10–14s` per clip), **Copyright Guard** with permanent blocklist memory, `5 → 1` countdown retention hook, platform-native **Follow (TikTok)** and **Subscribe (YouTube)** finale CTAs.
- **24/7 Standalone Server**: Runs independently of Antigravity via `npm run build && npm start` or Windows Startup auto-launch.

## Local 24/7 Run
```bash
npm install
npm run build
npm start
```
Open `http://localhost:5173/`.

## Cloud Deploy (Full Backend + 24/7 Autopilot)
Deploy directly from GitHub using the included `Dockerfile` and `render.yaml` (Render, Railway, or Fly.io), or enable **GitHub Pages** for the public browser-based Manual Studio.
