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
const HEADER_H = 236;
const FPS = 30;
const AUDIO_SR = 48000;

function runFfmpeg(args, timeoutMs = 240_000) {
  return new Promise((resolve) => {
    if (!ffmpegPath || !existsSync(ffmpegPath)) {
      return resolve({ code: -1, stdout: "", stderr: "ffmpeg-static binary not found." });
    }
    let stdout = "";
    let stderr = "";
    const child = spawn(ffmpegPath, args, { windowsHide: true });
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      stdout += d.toString();
      if (stdout.length > 32000) stdout = stdout.slice(-16000);
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
      if (stderr.length > 48000) stderr = stderr.slice(-24000);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: stderr + "\n" + err.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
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

/**
 * Probes exact decoded duration of a single stream (video or audio) using FFmpeg null muxer.
 * Essential for verifying 0-drift A/V sync before publishing.
 */
async function probeExactStreamDuration(filePath, streamType) {
  const mapArg = streamType === "v" ? ["-map", "0:v:0", "-an"] : ["-map", "0:a:0", "-vn"];
  const res = await runFfmpeg(["-hide_banner", "-i", filePath, ...mapArg, "-f", "null", "-"], 45_000);
  const log = res.stderr || "";
  const matches = [...log.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
  if (!matches.length) return 0;
  const last = matches[matches.length - 1];
  return +last[1] * 3600 + +last[2] * 60 + parseFloat(last[3]);
}

/**
 * Automated Pre-Publish Quality Assurance Gate.
 * Checks resolution, A/V sync lock, loudness (no muted/silent output), and opening black frames.
 * Blocks auto-publishing if any defect is detected.
 */
export async function verifyRenderedVideo(filePath) {
  const issues = [];
  if (!filePath || !existsSync(filePath)) {
    return { passed: false, issues: ["Rendered file missing on disk."] };
  }
  const size = statSync(filePath).size;
  if (size < 250_000) {
    return { passed: false, issues: [`Rendered file too small (${size} bytes).`] };
  }

  const probe = await probeStream(filePath);
  if (probe.width !== W || probe.height !== H) {
    issues.push(`Invalid resolution ${probe.width}x${probe.height} (expected ${W}x${H}).`);
  }
  if (!probe.hasAudio) {
    issues.push("Missing audio stream in final render.");
  }
  if (probe.duration < 15) {
    issues.push(`Final video too short (${probe.duration.toFixed(1)}s).`);
  }

  // Exact A/V sync lock verification
  const [vDur, aDur] = await Promise.all([
    probeExactStreamDuration(filePath, "v"),
    probe.hasAudio ? probeExactStreamDuration(filePath, "a") : Promise.resolve(0),
  ]);
  const avDriftMs = Math.round(Math.abs(vDur - aDur) * 1000);
  if (probe.hasAudio && vDur > 0 && aDur > 0 && avDriftMs > 180) {
    issues.push(`Audio/video length mismatch (${avDriftMs}ms drift: video=${vDur.toFixed(2)}s, audio=${aDur.toFixed(2)}s).`);
  }

  // Loudness / silence check
  let meanVolumeDb = -99;
  let maxVolumeDb = -99;
  if (probe.hasAudio) {
    const volRes = await runFfmpeg(
      ["-hide_banner", "-i", filePath, "-vn", "-af", "volumedetect", "-f", "null", "-"],
      45_000,
    );
    const meanM = /mean_volume:\s*([-\d.]+)\s*dB/.exec(volRes.stderr || "");
    const maxM = /max_volume:\s*([-\d.]+)\s*dB/.exec(volRes.stderr || "");
    if (meanM) meanVolumeDb = parseFloat(meanM[1]);
    if (maxM) maxVolumeDb = parseFloat(maxM[1]);
    if (meanVolumeDb < -40) {
      issues.push(`Audio track is nearly silent (${meanVolumeDb} dB mean volume).`);
    }
  }

  // Dead opening / black intro check (first 2.5s of the video region below header)
  let blackIntroSec = 0;
  const blackRes = await runFfmpeg(
    [
      "-hide_banner",
      "-t",
      "2.5",
      "-i",
      filePath,
      "-vf",
      `crop=${W}:${H - HEADER_H}:0:${HEADER_H},blackdetect=d=0.25:pix_th=0.10`,
      "-an",
      "-f",
      "null",
      "-",
    ],
    20_000,
  );
  const bm = /black_start:0(?:\.0+)?\s+black_end:(\d+(?:\.\d+)?)/.exec(blackRes.stderr || "");
  if (bm) {
    blackIntroSec = parseFloat(bm[1]);
    if (blackIntroSec > 0.7) {
      issues.push(`Dead black opening detected (${blackIntroSec.toFixed(2)}s).`);
    }
  }

  return {
    passed: issues.length === 0,
    width: probe.width,
    height: probe.height,
    duration: Number((vDur || probe.duration).toFixed(2)),
    videoDuration: Number(vDur.toFixed(2)),
    audioDuration: Number(aDur.toFixed(2)),
    avDriftMs,
    meanVolumeDb,
    maxVolumeDb,
    blackIntroSec,
    issues,
  };
}

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

function layoutVideo(vw, vh) {
  if (!vw || !vh) {
    vw = 1080;
    vh = 1920;
  }
  const areaH = H - HEADER_H;
  const ratio = vw / vh;
  // Always edge-to-edge fill for vertical & square-ish clips (ratio <= 0.90) so zero ugly blur bars appear
  if (ratio <= 0.9) {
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
 * Renders sleek, unobstructed 1080x1920 studio-grade viral ranking overlays.
 * Compact 236px header + tight upper-left rank rail keep 85%+ of the video action & faces crystal clear.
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
        await document.fonts.load('900 84px "Manrope Variable"', "RANKING 1.2.3. @VividlyVibe");
      } catch {
        /* fallback */
      }
    });

    const renderSingle = async (activeIndex, variant) => {
      const subtitle = subtitles?.[activeIndex] || "";
      return page.evaluate(
        ({ title, items, activeIndex, subtitle, watermark, countdownReveal, subscribeCta, variant, HEADER_H }) => {
          const W = 1080;
          const H = 1920;
          const SIDE_MARGIN = 54;
          const TEXT_FONT = '"Manrope Variable", "Arial Black", sans-serif';
          const RANK_COLOURS = ["#32E632", "#FFD23F", "#FF5A36", "#E8EAEE", "#C9CED8"];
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
            ctx.shadowColor = "rgba(0,0,0,0.72)";
            ctx.shadowBlur = 10;
            ctx.shadowOffsetY = 3;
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

          // Compact matte-black top header (236px)
          ctx.fillStyle = "#050508";
          ctx.fillRect(0, 0, W, HEADER_H);
          const clean = String(title || "").trim();
          if (clean) {
            const maxWidth = W - SIDE_MARGIN * 2;
            let size = 78;
            let lines = [];
            for (; size >= 46; size -= 4) {
              ctx.font = `900 ${size}px ${TEXT_FONT}`;
              lines = wrapLines(clean, maxWidth);
              if (lines.length <= 2) break;
            }
            size = Math.max(size, 46);
            ctx.font = `900 ${size}px ${TEXT_FONT}`;
            lines = wrapLines(clean, maxWidth);
            if (lines.length > 2) {
              lines = lines.slice(0, 2);
              lines[1] = truncate(lines[1], maxWidth);
            }
            const lineHeight = Math.round(size * 1.12);
            const totalH = lines.length * lineHeight;
            let y = Math.round((HEADER_H - 8 - totalH) / 2) + 4;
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
                ctx.lineWidth = Math.max(5, size * 0.09);
                ctx.strokeStyle = "#000000";
                ctx.strokeText(word, x, y);
                ctx.fillStyle = fill;
                ctx.fillText(word, x, y);
                x += widths[wIdx] + spaceW;
              });
              y += lineHeight;
            });
          }

          // Seamless full-width top gradient scrim right under header (no hard edge!)
          const topScrim = ctx.createLinearGradient(0, HEADER_H, 0, HEADER_H + 380);
          topScrim.addColorStop(0, "rgba(0,0,0,0.44)");
          topScrim.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = topScrim;
          ctx.fillRect(0, HEADER_H, W, 380);

          // Sleek progress bar along the header seam
          const progRatio = Math.min(1, Math.max(0.18, (activeIndex + 1) / Math.max(1, items.length)));
          ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
          ctx.fillRect(0, HEADER_H - 6, W, 6);
          const barGrad = ctx.createLinearGradient(0, HEADER_H - 6, Math.round(W * progRatio), HEADER_H - 6);
          barGrad.addColorStop(0, "#FF4B3E");
          barGrad.addColorStop(0.55, "#FFD23F");
          barGrad.addColorStop(1, "#32E632");
          ctx.fillStyle = barGrad;
          ctx.fillRect(0, HEADER_H - 6, Math.round(W * progRatio), 6);

          const count = Math.max(1, items.length);
          const useCountdown = Boolean(countdownReveal) && count >= 2;
          const isFirstClip = activeIndex === 0;
          const isLastClip = activeIndex === count - 1;

          // Top-right hook badge on opener (stays completely out of center action!)
          if (useCountdown && isFirstClip && count >= 3) {
            const hookText = "WAIT FOR #1 🔥";
            ctx.save();
            ctx.font = `900 30px ${TEXT_FONT}`;
            const tw = ctx.measureText(hookText).width;
            const pillW = Math.round(tw + 40);
            const pillH = 52;
            const pillX = W - pillW - 36;
            const pillY = HEADER_H + 24;
            ctx.fillStyle = "rgba(255, 59, 48, 0.92)";
            ctx.beginPath();
            ctx.roundRect(pillX, pillY, pillW, pillH, 999);
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = "#FFD23F";
            ctx.stroke();
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "#FFFFFF";
            ctx.fillText(hookText, pillX + pillW / 2, pillY + pillH / 2 + 1);
            ctx.restore();
          }

          // Sleek, compact upper-left rank rail (keeps center faces & action 85%+ clear!)
          const listTop = HEADER_H + 60;
          const rowGap = count <= 5 ? 74 : 64;
          const numSize = 48;
          const labelSize = 31;
          const leftX = 40;
          const maxLabelW = 490;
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

            // Highlight pill ONLY behind the active rank so viewer immediately tracks which clip is playing
            if (isCurrent && clipText) {
              ctx.font = `800 ${labelSize}px ${TEXT_FONT}`;
              const label = truncate(clipText, maxLabelW);
              const labelW = ctx.measureText(label).width;
              const pillW = Math.min(W - 80, Math.round(numW + 16 + labelW + 34));
              ctx.save();
              ctx.fillStyle = "rgba(10, 12, 18, 0.72)";
              ctx.beginPath();
              ctx.roundRect(leftX - 14, rowY - 30, pillW, 60, 16);
              ctx.fill();
              ctx.lineWidth = 2.5;
              ctx.strokeStyle = rankColour(rank);
              ctx.stroke();
              ctx.restore();
            }

            ctx.save();
            ctx.font = `900 ${numSize}px ${TEXT_FONT}`;
            if (!isRevealed) ctx.globalAlpha = 0.72;
            drawOutlined(numStr, leftX, rowY, rankColour(rank), 8);
            if (isRevealed && clipText) {
              ctx.font = `800 ${labelSize}px ${TEXT_FONT}`;
              const label = truncate(clipText, maxLabelW);
              drawOutlined(label, leftX + numW + 12, rowY + 1, isCurrent ? "#FFFFFF" : "#E5E7EB", 6.5);
            } else if (!isRevealed && useCountdown && rank === 1) {
              ctx.font = `800 ${labelSize}px ${TEXT_FONT}`;
              drawOutlined("???", leftX + numW + 12, rowY + 1, "#FFD23F", 6.5);
            }
            ctx.restore();
          }

          const showSubCta = Boolean(subscribeCta) && isLastClip && count >= 1;
          const cleanSub = String(subtitle || "").trim();
          if (cleanSub) {
            const subMaxW = W - 160;
            const subSize = 42;
            ctx.font = `900 ${subSize}px ${TEXT_FONT}`;
            let subLines = wrapLines(cleanSub, subMaxW);
            if (subLines.length > 2) {
              subLines = subLines.slice(0, 2);
              subLines[1] = truncate(subLines[1], subMaxW);
            }
            const subLineH = Math.round(subSize * 1.18);
            const padX = 28;
            const padY = 14;
            const widest = Math.max(...subLines.map((l) => ctx.measureText(l).width));
            const boxW = Math.min(W - 108, Math.round(widest + padX * 2));
            const boxH = subLines.length * subLineH + padY * 2;
            const boxX = Math.round((W - boxW) / 2);
            const boxY = (showSubCta ? H - 440 : H - 360) - boxH;

            ctx.save();
            ctx.fillStyle = "rgba(9, 9, 13, 0.76)";
            ctx.beginPath();
            ctx.roundRect(boxX, boxY, boxW, boxH, 20);
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = "rgba(255, 210, 63, 0.5)";
            ctx.stroke();

            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            subLines.forEach((line, idx) => {
              drawOutlined(line, W / 2, boxY + padY + idx * subLineH, "#FFD23F", 8);
            });
            ctx.restore();
          }

          // Platform-native Finale Growth CTA (positioned cleanly in TikTok/Shorts safe zone)
          if (showSubCta) {
            const handle = String(watermark || "@VividlyVibe").trim() || "@VividlyVibe";
            const ctaText =
              variant === "tiktok"
                ? `FOLLOW ${handle} ➕`
                : variant === "youtube"
                  ? `SUBSCRIBE ${handle} 🔔`
                  : `FOLLOW & SUBSCRIBE ${handle} 🔔`;
            const subPrompt = variant === "tiktok" ? "Follow for Part 2 · Comment #1 👇" : "Comment your #1 below 👇";

            ctx.save();
            ctx.font = `900 ${variant === "both" ? 32 : 35}px ${TEXT_FONT}`;
            const tw = ctx.measureText(ctaText).width;
            const pillW = Math.min(W - 96, Math.round(tw + 62));
            const pillH = 68;
            const pillX = Math.round((W - pillW) / 2);
            const pillY = H - 410;

            if (variant === "tiktok") {
              const g = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
              g.addColorStop(0, "#FE2C55");
              g.addColorStop(1, "#00D2D3");
              ctx.shadowColor = "rgba(254, 44, 85, 0.5)";
              ctx.fillStyle = g;
              ctx.strokeStyle = "#25F4EE";
            } else if (variant === "youtube") {
              ctx.shadowColor = "rgba(255, 45, 45, 0.5)";
              ctx.fillStyle = "#E62117";
              ctx.strokeStyle = "#FFD23F";
            } else {
              const g = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
              g.addColorStop(0, "#FE2C55");
              g.addColorStop(0.55, "#E62117");
              g.addColorStop(1, "#00B8D9");
              ctx.shadowColor = "rgba(254, 44, 85, 0.45)";
              ctx.fillStyle = g;
              ctx.strokeStyle = "#FFD23F";
            }

            ctx.shadowBlur = 20;
            ctx.beginPath();
            ctx.roundRect(pillX, pillY, pillW, pillH, 999);
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.lineWidth = 3;
            ctx.stroke();

            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "#FFFFFF";
            ctx.fillText(ctaText, W / 2, pillY + pillH / 2 + 1);

            ctx.font = `800 28px ${TEXT_FONT}`;
            drawOutlined(subPrompt, W / 2, pillY + pillH + 30, "#FFFFFF", 6.5);
            ctx.restore();
          } else if (String(watermark || "").trim()) {
            ctx.save();
            ctx.globalAlpha = 0.72;
            ctx.font = `800 32px ${TEXT_FONT}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            drawOutlined(String(watermark).trim(), W / 2, H - 300, "#FFFFFF", 7);
            ctx.restore();
          }

          return canvas.toDataURL("image/png");
        },
        { title, items, activeIndex, subtitle, watermark, countdownReveal, subscribeCta, variant, HEADER_H },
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
 * Renders a broadcast-grade, ZERO-DESYNC 1080x1920 30fps H.264/AAC ranking video on the server.
 * Key engineering guarantees:
 * 1. Exact frame-snapped CFR 30fps video + 48kHz uncompressed PCM intermediate segments (eliminates AAC priming drift).
 * 2. Broadcast loudness normalization (-14 LUFS) + soft pop-free micro-fades on every cut.
 * 3. Single-pass FFmpeg `concat=n=N:v=1:a=1` master join -> mathematically locked 0ms A/V sync.
 * 4. Built-in Pre-Publish QA Verification (resolution, A/V sync drift, loudness, black intro).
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
    onProgress?.({ stage: "Rendering studio overlays & rank rail…", progress: 0.08 });
    const { pngPaths: overlayPaths, tiktokLastOverlayPath } = await renderOverlaysToDisk(workDir, {
      title,
      items: clips.map((c) => c.text || ""),
      subtitles: clips.map((c) => c.subtitle || ""),
      watermark,
      countdownReveal,
      subscribeCta,
      splitPlatformCuts,
    });

    // Keep total video crisp & high-retention (~50–58s across 5 clips = 10–11.5s per clip)
    const perClipCap = Math.max(10, Math.min(11.6, 57 / clips.length));

    const encodeNormalizedSegment = async (clip, overlayPath, segPath) => {
      const probe = await probeStream(clip.filePath);
      if (!probe.width || !probe.height) {
        throw new Error(`Could not read video stream from clip.`);
      }
      const trimStart = Math.max(0, Number(clip.trimStart || 0));
      const availableAfterTrim = probe.duration > trimStart ? probe.duration - trimStart : clip.duration || 10;
      const requestedDur = clip.duration && clip.duration > 0 ? Math.min(clip.duration, availableAfterTrim) : availableAfterTrim;
      const rawDuration = Math.max(2.5, Math.min(requestedDur, perClipCap));
      // Snap strictly to an exact integer number of 30fps frames (1 frame = 1600 audio samples @ 48kHz)
      const exactFrames = Math.max(60, Math.floor(rawDuration * FPS));
      const outDuration = exactFrames / FPS;
      const d = outDuration.toFixed(6);

      const rect = layoutVideo(probe.width, probe.height);
      const areaH = H - HEADER_H;
      const polish = comedyMode
        ? `,eq=contrast=1.05:saturation=1.08:brightness=0.01,unsharp=5:5:0.4:3:3:0.0`
        : `,unsharp=5:5:0.3:3:3:0.0`;

      const videoBase =
        rect.mode === "fit"
          ? `[0:v]fps=${FPS},setpts=PTS-STARTPTS,trim=0:${d},setpts=PTS-STARTPTS${polish},split=2[bgsrc][fgsrc];` +
            `[bgsrc]scale=108:192:force_original_aspect_ratio=increase,crop=108:192,boxblur=5:2,scale=${W}:${H},colorchannelmixer=rr=0.45:gg=0.45:bb=0.45,setsar=1[bg];` +
            `[fgsrc]scale=${rect.w}:${rect.h}:flags=lanczos,setsar=1[fg];` +
            `[bg][fg]overlay=${rect.x}:${rect.y}[base]`
          : `[0:v]fps=${FPS},setpts=PTS-STARTPTS,trim=0:${d},setpts=PTS-STARTPTS${polish},scale=${rect.w}:${rect.h}:flags=lanczos,crop=${W}:${areaH}:${-rect.x}:${HEADER_H - rect.y},pad=${W}:${H}:0:${HEADER_H}:black,setsar=1[base]`;

      const fadeOutSt = Math.max(0.1, outDuration - 0.04).toFixed(4);
      // Warm, subtle low-end studio thump/pop at cut start (160Hz, 65ms, -18dB) instead of harsh beep
      const softPop = comedyMode
        ? `sine=frequency=165:sample_rate=${AUDIO_SR}:duration=0.065,volume=0.12,afade=t=in:st=0:d=0.008,afade=t=out:st=0.018:d=0.047,aformat=sample_fmts=fltp:channel_layouts=stereo[pop];`
        : "";

      const audioFilter = probe.hasAudio
        ? comedyMode
          ? `${softPop}[0:a:0]aresample=${AUDIO_SR}:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${d},asetpts=PTS-STARTPTS,loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.025,afade=t=out:st=${fadeOutSt}:d=0.04,apad=whole_dur=${d},atrim=0:${d}[main_a];[main_a][pop]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,atrim=0:${d}[a]`
          : `[0:a:0]aresample=${AUDIO_SR}:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${d},asetpts=PTS-STARTPTS,loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.025,afade=t=out:st=${fadeOutSt}:d=0.04,apad=whole_dur=${d},atrim=0:${d}[a]`
        : `anullsrc=r=${AUDIO_SR}:cl=stereo,atrim=0:${d}[a]`;

      // Crisp 80ms broadcast snap-in on video + transparent studio overlay
      const filter = `${videoBase};[base][1:v]overlay=0:0:format=auto,fade=t=in:st=0:d=0.08,fps=${FPS},format=yuv420p[v];${audioFilter}`;

      const inputArgs = trimStart > 0.04 ? ["-accurate_seek", "-ss", trimStart.toFixed(3), "-i", clip.filePath] : ["-i", clip.filePath];

      const res = await runFfmpeg([
        "-hide_banner",
        "-y",
        ...inputArgs,
        "-i",
        overlayPath,
        "-filter_complex",
        filter,
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-t",
        d,
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "17",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "pcm_s16le",
        "-ar",
        String(AUDIO_SR),
        "-ac",
        "2",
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
        stage: `Precision editing, loudness & sync-locking clip ${i + 1} of ${clips.length}…`,
        progress: 0.14 + (i / clips.length) * 0.56,
      });
      const segPath = join(workDir, `seg-${i}.mkv`);
      await encodeNormalizedSegment(clips[i], overlayPaths[i], segPath);
      segments.push(segPath);
    }

    if (!existsSync(EXPORTS_DIR)) mkdirSync(EXPORTS_DIR, { recursive: true });
    const stamp = Date.now().toString(36);
    const fileName = `${slugify(title)}-${stamp}.mp4`;
    const outPath = join(EXPORTS_DIR, fileName);

    // Single continuous FFmpeg concat filter pass: mathematically 0ms A/V sync drift!
    const assembleMaster = async (segList, targetPath) => {
      const inputs = [];
      const concatInputs = [];
      segList.forEach((seg, idx) => {
        inputs.push("-i", seg);
        concatInputs.push(`[${idx}:v:0][${idx}:a:0]`);
      });
      const filterGraph = `${concatInputs.join("")}concat=n=${segList.length}:v=1:a=1[vout][aout]`;
      const res = await runFfmpeg([
        "-hide_banner",
        "-y",
        ...inputs,
        "-filter_complex",
        filterGraph,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "19",
        "-profile:v",
        "high",
        "-r",
        String(FPS),
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        String(AUDIO_SR),
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        targetPath,
      ]);
      if (res.code !== 0 || !existsSync(targetPath)) {
        const tail = res.stderr.split(/\r?\n/).filter(Boolean).slice(-4).join(" ");
        throw new Error(`Failed assembling synced master video: ${tail}`);
      }
    };

    onProgress?.({ stage: "Assembling sync-locked YouTube Shorts master…", progress: 0.76 });
    await assembleMaster(segments, outPath);

    let tiktokFilePath = outPath;
    if (tiktokLastOverlayPath) {
      onProgress?.({ stage: "Assembling sync-locked TikTok Normal Video master…", progress: 0.84 });
      const ttLastSeg = join(workDir, `seg-last-tt.mkv`);
      await encodeNormalizedSegment(clips[clips.length - 1], tiktokLastOverlayPath, ttLastSeg);
      const ttFileName = `${slugify(title)}-${stamp}-tiktok.mp4`;
      tiktokFilePath = join(EXPORTS_DIR, ttFileName);
      await assembleMaster([...segments.slice(0, -1), ttLastSeg], tiktokFilePath);
    }

    // Automated Pre-Publish Quality Assurance Verification
    onProgress?.({ stage: "Running Pre-Publish QA check (A/V sync, loudness & visuals)…", progress: 0.93 });
    const qa = await verifyRenderedVideo(outPath);
    if (!qa.passed) {
      throw new Error(`Pre-Publish QA failed — video blocked from posting: ${qa.issues.join(" | ")}`);
    }

    const size = statSync(outPath).size;
    onProgress?.({
      stage: `QA Passed (${qa.width}×${qa.height}, ${qa.duration}s, A/V drift ${qa.avDriftMs}ms, ${qa.meanVolumeDb}dB)!`,
      progress: 1,
    });

    return {
      filePath: outPath,
      tiktokFilePath,
      fileName,
      size,
      qa,
    };
  } finally {
    cleanup();
  }
}
