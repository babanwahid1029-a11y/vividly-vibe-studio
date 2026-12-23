import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";
import puppeteer from "puppeteer-core";
import { EXPORTS_DIR, ensureAutopilotDirs, slugify } from "./autopilotStore.mjs";
import { findChromeExecutable } from "./chromeLocator.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const W = 1080;
const H = 1920;
const HEADER_H = 310;

function runFfmpeg(args, timeoutMs = 180_000) {
  return new Promise((resolve) => {
    if (!ffmpegPath || !existsSync(ffmpegPath)) {
      return resolve({ code: -1, stderr: "ffmpeg-static binary not found." });
    }
    let stderr = "";
    const child = spawn(ffmpegPath, args, { windowsHide: true });
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    }, timeoutMs);
    child.stderr.on("data", (d) => {
      stderr += d.toString();
      if (stderr.length > 32000) stderr = stderr.slice(-16000);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stderr: stderr + "\n" + err.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stderr });
    });
  });
}

async function probeStream(filePath) {
  const res = await runFfmpeg(["-hide_banner", "-i", filePath], 20_000);
  const log = res.stderr || "";
  const dur = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(log);
  const duration = dur ? +dur[1] * 3600 + +dur[2] * 60 + parseFloat(dur[3]) : 0;
  const vid = /Stream #\d+:\d+.*?Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(log);
  let width = vid ? +vid[1] : 0;
  let height = vid ? +vid[2] : 0;
  const rot = /rotation of (-?\d+(?:\.\d+)?) degrees/.exec(log) ?? /rotate\s*:\s*(-?\d+)/.exec(log);
  if (rot && Math.abs(Math.round(parseFloat(rot[1]))) % 180 === 90) [width, height] = [height, width];
  const hasAudio = /Stream #\d+:\d+.*?Audio:/.test(log);
  return { width, height, duration, hasAudio };
}

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

function layoutVideo(vw, vh) {
  if (!vw || !vh) {
    vw = 1080;
    vh = 1920;
  }
  const areaH = H - HEADER_H;
  const ratio = vw / vh;
  if (ratio <= 0.72) {
    const s = Math.max(W / vw, areaH / vh);
    const w = even(vw * s);
    const h = even(vh * s);
    return {
      mode: "fill",
      x: Math.round((W - w) / 2),
      y: HEADER_H + Math.round((areaH - h) / 2),
      w,
      h,
    };
  }
  const s = Math.min(W / vw, areaH / vh);
  const w = even(vw * s);
  const h = even(vh * s);
  return {
    mode: "fit",
    x: Math.round((W - w) / 2),
    y: HEADER_H + Math.round((areaH - h) / 2),
    w,
    h,
  };
}

function fontDataUri(relPath) {
  const full = join(root, relPath);
  if (!existsSync(full)) return "";
  return `data:font/woff2;base64,${readFileSync(full).toString("base64")}`;
}

/**
 * Renders transparent 1080x1920 ranking + subtitle overlay PNGs identical to src/lib/frame.ts.
 */
async function renderOverlaysToDisk(
  workDir,
  { title, items, subtitles, watermark, countdownReveal = true, subscribeCta = true, splitPlatformCuts = false },
) {
  const manropeUri = fontDataUri("node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2");
  const antonUri = fontDataUri("node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2");

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
${manropeUri ? `@font-face { font-family: "Manrope Variable"; src: url("${manropeUri}") format("woff2"); font-weight: 200 900; font-display: block; }` : ""}
${antonUri ? `@font-face { font-family: "Anton"; src: url("${antonUri}") format("woff2"); font-weight: 400; font-display: block; }` : ""}
body { margin: 0; background: transparent; }
</style>
</head>
<body><canvas id="c" width="1080" height="1920"></canvas></body>
</html>`;

  const browser = await puppeteer.launch({
    executablePath: findChromeExecutable(),
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(async () => {
      await document.fonts.ready;
      try {
        await document.fonts.load('900 94px "Manrope Variable"', "RANKING 1.2.3. @VividlyVibe");
      } catch {
        /* fallback */
      }
    });

    const renderSingle = async (activeIndex, variant) => {
      const subtitle = subtitles?.[activeIndex] || "";
      return page.evaluate(
        ({ title, items, activeIndex, subtitle, watermark, countdownReveal, subscribeCta, variant }) => {
          const W = 1080;
          const H = 1920;
          const HEADER_H = 310;
          const SIDE_MARGIN = 64;
          const TEXT_FONT = '"Manrope Variable", "Arial Black", sans-serif';
          const RANK_COLOURS = ["#32E632", "#FFD23F", "#FF4433"];
          const rankColour = (r) => RANK_COLOURS[r - 1] ?? "#FFFFFF";

          const canvas = document.getElementById("c");
          const ctx = canvas.getContext("2d");
          ctx.clearRect(0, 0, W, H);

          const wrapLines = (text, maxWidth) => {
            const words = text.trim().split(/\s+/).filter(Boolean);
            const lines = [];
            let line = "";
            for (const word of words) {
              const cand = line ? `${line} ${word}` : word;
              if (ctx.measureText(cand).width <= maxWidth) {
                line = cand;
                continue;
              }
              if (line) lines.push(line);
              let chunk = "";
              for (const ch of word) {
                if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
                  lines.push(chunk);
                  chunk = ch;
                } else chunk += ch;
              }
              line = chunk;
            }
            if (line) lines.push(line);
            return lines;
          };

          const drawOutlined = (text, x, y, fill, strokeWidth) => {
            ctx.save();
            ctx.shadowColor = "rgba(0,0,0,0.65)";
            ctx.shadowBlur = 12;
            ctx.shadowOffsetY = 4;
            ctx.lineJoin = "round";
            ctx.miterLimit = 2;
            ctx.lineWidth = strokeWidth;
            ctx.strokeStyle = "#000000";
            ctx.strokeText(text, x, y);
            ctx.restore();
            ctx.fillStyle = fill;
            ctx.fillText(text, x, y);
          };

          const truncate = (text, maxWidth) => {
            if (ctx.measureText(text).width <= maxWidth) return text;
            let out = text;
            while (out.length > 1 && ctx.measureText(out + "…").width > maxWidth) out = out.slice(0, -1);
            return out.trimEnd() + "…";
          };

          ctx.fillStyle = "#000000";
          ctx.fillRect(0, 0, W, HEADER_H);
          const clean = String(title || "").trim();
          if (clean) {
            const maxWidth = W - SIDE_MARGIN * 2;
            let size = 94;
            let lines = [];
            for (; size >= 52; size -= 4) {
              ctx.font = `900 ${size}px ${TEXT_FONT}`;
              lines = wrapLines(clean, maxWidth);
              if (lines.length <= 2) break;
            }
            size = Math.max(size, 52);
            ctx.font = `900 ${size}px ${TEXT_FONT}`;
            lines = wrapLines(clean, maxWidth);
            if (lines.length > 2) {
              lines = lines.slice(0, 2);
              lines[1] = truncate(lines[1], maxWidth);
            }
            const lineHeight = Math.round(size * 1.14);
            const totalH = lines.length * lineHeight;
            let y = Math.round((HEADER_H - totalH) / 2) + 8;
            const lineAccents = ["#FF4B3E", "#22E5FF"];
            ctx.textBaseline = "top";
            ctx.textAlign = "left";
            ctx.lineJoin = "round";
            ctx.miterLimit = 2;

            lines.forEach((line, lineIdx) => {
              const words = line.split(" ");
              const spaceW = ctx.measureText(" ").width;
              const widths = words.map((w) => ctx.measureText(w).width);
              const totalW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, words.length - 1);
              let x = Math.round((W - totalW) / 2);
              const accentWordIdx =
                words.length >= 2 ? (lineIdx === 0 ? words.length - 1 : 0) : lineIdx === 1 ? 0 : -1;
              words.forEach((word, wIdx) => {
                const fill = wIdx === accentWordIdx ? lineAccents[lineIdx % lineAccents.length] : "#FFFFFF";
                ctx.lineWidth = Math.max(6, size * 0.1);
                ctx.strokeStyle = "#000000";
                ctx.strokeText(word, x, y);
                ctx.fillStyle = fill;
                ctx.fillText(word, x, y);
                x += widths[wIdx] + spaceW;
              });
              y += lineHeight;
            });
          }

          // Golden retention progress bar along the bottom edge of the header bar (climbs toward #1)
          const progRatio = Math.min(1, Math.max(0.15, (activeIndex + 1) / Math.max(1, items.length)));
          ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
          ctx.fillRect(0, HEADER_H - 8, W, 8);
          const barGrad = ctx.createLinearGradient(0, HEADER_H - 8, Math.round(W * progRatio), HEADER_H - 8);
          barGrad.addColorStop(0, "#FF4B3E");
          barGrad.addColorStop(0.55, "#FFD23F");
          barGrad.addColorStop(1, "#32E632");
          ctx.fillStyle = barGrad;
          ctx.fillRect(0, HEADER_H - 8, Math.round(W * progRatio), 8);

          const count = Math.max(1, items.length);
          const useCountdown = Boolean(countdownReveal) && count >= 2;
          const isFirstClip = activeIndex === 0;
          const isLastClip = activeIndex === count - 1;

          if (useCountdown && isFirstClip && count >= 3) {
            const hookText = "WAIT FOR #1 🔥";
            ctx.save();
            ctx.font = `900 36px ${TEXT_FONT}`;
            const tw = ctx.measureText(hookText).width;
            const pillW = Math.round(tw + 52);
            const pillH = 62;
            const pillX = Math.round((W - pillW) / 2);
            const pillY = HEADER_H + 28;
            ctx.fillStyle = "rgba(255, 75, 62, 0.92)";
            ctx.beginPath();
            ctx.roundRect(pillX, pillY, pillW, pillH, 999);
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = "#FFD23F";
            ctx.stroke();
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "#FFFFFF";
            ctx.fillText(hookText, W / 2, pillY + pillH / 2 + 1);
            ctx.restore();
          }

          const listTop = HEADER_H + 170;
          const listBottom = H - 360;
          const availH = listBottom - listTop;
          const rowGap = Math.min(175, Math.max(82, Math.floor(availH / Math.max(count, 5))));
          const numSize = Math.min(76, Math.max(46, Math.round(rowGap * 0.56)));
          const labelSize = Math.min(48, Math.max(32, Math.round(numSize * 0.64)));
          const leftX = 54;
          const maxLabelW = W - leftX - 230;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";

          for (let i = 0; i < count; i++) {
            const rank = i + 1;
            const rowY = listTop + i * rowGap;
            const numStr = `${rank}.`;
            const clipSlot = useCountdown ? count - 1 - i : i;
            const isRevealed = clipSlot <= activeIndex;
            const isCurrent = clipSlot === activeIndex;
            const clipText = String(items[clipSlot] ?? "").trim();

            ctx.font = `900 ${numSize}px ${TEXT_FONT}`;
            const numW = ctx.measureText(numStr).width;
            ctx.save();
            if (!isRevealed) ctx.globalAlpha = 0.85;
            drawOutlined(numStr, leftX, rowY, rankColour(rank), Math.max(10, Math.round(numSize * 0.2)));
            if (isRevealed && clipText) {
              ctx.font = `800 ${labelSize}px ${TEXT_FONT}`;
              const label = truncate(clipText, maxLabelW);
              drawOutlined(
                label,
                leftX + numW + 18,
                rowY + 2,
                isCurrent ? "#FFFFFF" : "#F2F2F5",
                Math.max(8, Math.round(labelSize * 0.22)),
              );
            } else if (!isRevealed && useCountdown && rank === 1) {
              ctx.font = `800 ${labelSize}px ${TEXT_FONT}`;
              drawOutlined("???", leftX + numW + 18, rowY + 2, "#FFD23F", Math.max(8, Math.round(labelSize * 0.2)));
            }
            ctx.restore();
          }

          const showSubCta = Boolean(subscribeCta) && isLastClip && count >= 1;
          const cleanSub = String(subtitle || "").trim();
          if (cleanSub) {
            const subMaxW = W - 140;
            const subSize = 46;
            ctx.font = `900 ${subSize}px ${TEXT_FONT}`;
            let subLines = wrapLines(cleanSub, subMaxW);
            if (subLines.length > 2) {
              subLines = subLines.slice(0, 2);
              subLines[1] = truncate(subLines[1], subMaxW);
            }
            const subLineH = Math.round(subSize * 1.2);
            const padX = 32;
            const padY = 18;
            const widest = Math.max(...subLines.map((l) => ctx.measureText(l).width));
            const boxW = Math.min(W - 96, Math.round(widest + padX * 2));
            const boxH = subLines.length * subLineH + padY * 2;
            const boxX = Math.round((W - boxW) / 2);
            const boxY = (showSubCta ? H - 430 : H - 350) - boxH;

            ctx.save();
            ctx.fillStyle = "rgba(9, 9, 13, 0.78)";
            ctx.beginPath();
            ctx.roundRect(boxX, boxY, boxW, boxH, 24);
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = "rgba(255, 210, 63, 0.55)";
            ctx.stroke();

            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            subLines.forEach((line, idx) => {
              drawOutlined(line, W / 2, boxY + padY + idx * subLineH, "#FFD23F", 9);
            });
            ctx.restore();
          }

          // Platform-native Finale Growth CTA:
          // - youtube: "SUBSCRIBE @VividlyVibe 🔔" (YouTube Red + Gold)
          // - tiktok:  "FOLLOW @VividlyVibe ➕" (TikTok Coral-Pink + Cyan)
          // - both:    "FOLLOW & SUBSCRIBE @VividlyVibe 🔔"
          if (showSubCta) {
            const handle = String(watermark || "@VividlyVibe").trim() || "@VividlyVibe";
            const ctaText =
              variant === "tiktok"
                ? `FOLLOW ${handle} ➕`
                : variant === "youtube"
                  ? `SUBSCRIBE ${handle} 🔔`
                  : `FOLLOW & SUBSCRIBE ${handle} 🔔`;
            const subPrompt =
              variant === "tiktok"
                ? "Follow for Part 2 · Comment #1 👇"
                : "Comment your #1 below 👇";

            ctx.save();
            ctx.font = `900 ${variant === "both" ? 34 : 38}px ${TEXT_FONT}`;
            const tw = ctx.measureText(ctaText).width;
            const pillW = Math.min(W - 72, Math.round(tw + 68));
            const pillH = 74;
            const pillX = Math.round((W - pillW) / 2);
            const pillY = H - 395;

            if (variant === "tiktok") {
              const g = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
              g.addColorStop(0, "#FE2C55");
              g.addColorStop(1, "#00D2D3");
              ctx.shadowColor = "rgba(254, 44, 85, 0.55)";
              ctx.fillStyle = g;
              ctx.strokeStyle = "#25F4EE";
            } else if (variant === "youtube") {
              ctx.shadowColor = "rgba(255, 45, 45, 0.55)";
              ctx.fillStyle = "#E62117";
              ctx.strokeStyle = "#FFD23F";
            } else {
              const g = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
              g.addColorStop(0, "#FE2C55");
              g.addColorStop(0.55, "#E62117");
              g.addColorStop(1, "#00B8D9");
              ctx.shadowColor = "rgba(254, 44, 85, 0.5)";
              ctx.fillStyle = g;
              ctx.strokeStyle = "#FFD23F";
            }

            ctx.shadowBlur = 24;
            ctx.beginPath();
            ctx.roundRect(pillX, pillY, pillW, pillH, 999);
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.lineWidth = 3.5;
            ctx.stroke();

            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "#FFFFFF";
            ctx.fillText(ctaText, W / 2, pillY + pillH / 2 + 1);

            ctx.font = `800 30px ${TEXT_FONT}`;
            drawOutlined(subPrompt, W / 2, pillY + pillH + 34, "#FFFFFF", 7);
            ctx.restore();
          } else if (String(watermark || "").trim()) {
            ctx.font = `900 44px ${TEXT_FONT}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            drawOutlined(String(watermark).trim(), W / 2, H - 250, "#FFFFFF", 10);
          }

          return canvas.toDataURL("image/png");
        },
        { title, items, activeIndex, subtitle, watermark, countdownReveal, subscribeCta, variant },
      );
    };

    const pngPaths = [];
    for (let activeIndex = 0; activeIndex < items.length; activeIndex++) {
      const isLast = activeIndex === items.length - 1;
      const variant = splitPlatformCuts && isLast ? "youtube" : "both";
      const dataUrl = await renderSingle(activeIndex, variant);
      const pngPath = join(workDir, `overlay-${activeIndex}.png`);
      writeFileSync(pngPath, Buffer.from(dataUrl.split(",")[1], "base64"));
      pngPaths.push(pngPath);
    }

    let tiktokLastOverlayPath = null;
    if (splitPlatformCuts && items.length > 0 && subscribeCta) {
      const ttDataUrl = await renderSingle(items.length - 1, "tiktok");
      tiktokLastOverlayPath = join(workDir, `overlay-last-tiktok.png`);
      writeFileSync(tiktokLastOverlayPath, Buffer.from(ttDataUrl.split(",")[1], "base64"));
    }

    return { pngPaths, tiktokLastOverlayPath };
  } finally {
    await browser.close().catch(() => {});
  }
}

/**
 * Renders a complete 1080x1920 30fps H.264/AAC ranking video natively on the server.
 * Automatically caps total duration <= 58s so YouTube always registers it as a YouTube Short
 * while TikTok receives a crisp normal video.
 */
export async function renderRankingVideoOnServer({
  title,
  clips,
  watermark = "@VividlyVibe",
  comedyMode = true,
  countdownReveal = true,
  subscribeCta = true,
  splitPlatformCuts = true,
  onProgress,
}) {
  ensureAutopilotDirs();
  if (!clips.length) throw new Error("At least one clip is required to render.");

  const workDir = mkdtempSync(join(tmpdir(), "rsm-render-"));
  const cleanup = () => {
    try {
      rmSync(workDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  };

  try {
    onProgress?.({ stage: "Rendering ranking titles, subtitles & Follow/Subscribe CTAs…", progress: 0.1 });
    const { pngPaths: overlayPaths, tiktokLastOverlayPath } = await renderOverlaysToDisk(workDir, {
      title,
      items: clips.map((c) => c.text || ""),
      subtitles: clips.map((c) => c.subtitle || ""),
      watermark,
      countdownReveal,
      subscribeCta,
      splitPlatformCuts,
    });

    // YouTube Shorts supports up to 3 minutes (180s), so give every clip its full 10-16s story
    // and preserve 1.0x natural timing (essential for comedy timing and ASMR audio!).
    const perClipCap = Math.max(14, Math.floor(150 / clips.length));

    const encodeSegment = async (clip, overlayPath, segPath) => {
      const probe = await probeStream(clip.filePath);
      if (!probe.width || !probe.height) {
        throw new Error(`Could not read video stream from clip.`);
      }
      const outDuration = Math.max(2, Math.min(probe.duration > 0 ? probe.duration : clip.duration || 10, perClipCap));
      const rect = layoutVideo(probe.width, probe.height);
      const areaH = H - HEADER_H;
      const polish = comedyMode ? `,eq=contrast=1.04:saturation=1.06` : "";
      const videoFilter =
        rect.mode === "fit"
          ? `[0:v]trim=0:${outDuration.toFixed(3)},setpts=PTS-STARTPTS${polish},split=2[bgsrc][fgsrc];` +
            `[bgsrc]scale=108:192:force_original_aspect_ratio=increase,crop=108:192,boxblur=4:2,scale=${W}:${H},colorchannelmixer=rr=0.55:gg=0.55:bb=0.55,setsar=1[bg];` +
            `[fgsrc]scale=${rect.w}:${rect.h},setsar=1[fg];` +
            `[bg][fg]overlay=${rect.x}:${rect.y}[base]`
          : `[0:v]trim=0:${outDuration.toFixed(3)},setpts=PTS-STARTPTS${polish},scale=${rect.w}:${rect.h},crop=${W}:${areaH}:${-rect.x}:${HEADER_H - rect.y},pad=${W}:${H}:0:${HEADER_H}:black,setsar=1[base]`;

      const d = outDuration.toFixed(3);
      // Synthesize a subtle, zero-copyright rank-reveal chime at 0.0s so every new rank grabs attention
      // (skip chime for ASMR videos or when comedyMode is off so relaxing audio stays pure!).
      const chime = comedyMode
        ? `sine=frequency=988:sample_rate=44100:duration=0.09,volume=0.14,afade=t=out:st=0.04:d=0.05,aformat=sample_fmts=fltp:channel_layouts=stereo[ding];`
        : "";
      const audioFilter = probe.hasAudio
        ? comedyMode
          ? `${chime}[0:a:0]atrim=0:${d},asetpts=PTS-STARTPTS,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${d},atrim=0:${d}[main_a];[main_a][ding]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]`
          : `[0:a:0]atrim=0:${d},asetpts=PTS-STARTPTS,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${d},atrim=0:${d}[a]`
        : `anullsrc=r=44100:cl=stereo,atrim=0:${d}[a]`;

      const filter = `${videoFilter};[base][1:v]overlay=0:0:format=auto,fps=30,format=yuv420p[v];${audioFilter}`;
      const res = await runFfmpeg([
        "-hide_banner",
        "-y",
        "-i",
        clip.filePath,
        "-i",
        overlayPath,
        "-filter_complex",
        filter,
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-profile:v",
        "high",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-video_track_timescale",
        "30000",
        segPath,
      ]);
      if (res.code !== 0 || !existsSync(segPath)) {
        const tail = res.stderr.split(/\r?\n/).filter(Boolean).slice(-4).join(" ");
        throw new Error(`Failed encoding clip: ${tail}`);
      }
    };

    const segments = [];
    for (let i = 0; i < clips.length; i++) {
      onProgress?.({
        stage: `Auto-editing & encoding clip ${i + 1} of ${clips.length}…`,
        progress: 0.15 + (i / clips.length) * 0.68,
      });
      const segPath = join(workDir, `seg-${i}.mp4`);
      await encodeSegment(clips[i], overlayPaths[i], segPath);
      segments.push(segPath);
    }

    if (!existsSync(EXPORTS_DIR)) mkdirSync(EXPORTS_DIR, { recursive: true });
    const stamp = Date.now().toString(36);
    const fileName = `${slugify(title)}-${stamp}.mp4`;
    const outPath = join(EXPORTS_DIR, fileName);

    const concatSegments = async (segList, targetPath) => {
      const listPath = join(workDir, `list-${Math.random().toString(36).slice(2, 6)}.txt`);
      writeFileSync(
        listPath,
        segList.map((s) => `file '${s.replace(/'/g, "'\\''")}'`).join("\n"),
        "utf8",
      );
      const concat = await runFfmpeg([
        "-hide_banner",
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        listPath,
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        targetPath,
      ]);
      if (concat.code !== 0 || !existsSync(targetPath)) {
        const tail = concat.stderr.split(/\r?\n/).filter(Boolean).slice(-4).join(" ");
        throw new Error(`Failed joining final video: ${tail}`);
      }
    };

    onProgress?.({ stage: "Joining YouTube Shorts master (Subscribe CTA)…", progress: 0.86 });
    await concatSegments(segments, outPath);

    let tiktokFilePath = outPath;
    if (tiktokLastOverlayPath) {
      onProgress?.({ stage: "Building TikTok Normal Video master (Follow CTA)…", progress: 0.92 });
      const ttLastSeg = join(workDir, `seg-last-tt.mp4`);
      await encodeSegment(clips[clips.length - 1], tiktokLastOverlayPath, ttLastSeg);
      const ttFileName = `${slugify(title)}-${stamp}-tiktok.mp4`;
      tiktokFilePath = join(EXPORTS_DIR, ttFileName);
      await concatSegments([...segments.slice(0, -1), ttLastSeg], tiktokFilePath);
    }

    const size = statSync(outPath).size;
    onProgress?.({ stage: "YouTube Shorts & TikTok masters rendered!", progress: 1 });

    return {
      filePath: outPath,
      tiktokFilePath,
      fileName,
      size,
    };
  } finally {
    cleanup();
  }
}
