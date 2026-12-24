// Shared frame geometry and viral Shorts ranking overlay renderer.
// The SAME functions are used by the live preview and by the MP4 exporter,
// so what you see in the preview is exactly what is burned into the video.

export const W = 1080;
export const H = 1920;

/** Top solid black header bar height for the main title. */
export const HEADER_H = 310;
export const CHANNEL_HANDLE = "@VividlyVibe";

/** Per-rank number colours: 1 = green, 2 = yellow, 3 = red, 4+ = white. */
export const RANK_COLOURS = [
  "#32E632", // 1. Green
  "#FFD23F", // 2. Yellow
  "#FF4433", // 3. Red
];

export function rankColour(rank: number): string {
  return RANK_COLOURS[rank - 1] ?? "#FFFFFF";
}

const TITLE_FONT = '"Anton", "Impact", sans-serif';
const TEXT_FONT = '"Manrope Variable", "Arial Black", sans-serif';
const SIDE_MARGIN = 64;

export interface OverlayInput {
  title: string;
  /** Individual clip texts in display order (index 0 = #1, index 1 = #2, ...). */
  items: string[];
  /** 0-based index of the currently playing clip. */
  activeIndex: number;
  /** Optional burned-in subtitle text displayed in the lower safe zone. */
  subtitle?: string;
  watermark?: string;
  /** Custom top black header bar height (0..560, default 310). */
  headerHeight?: number;
  /** Whether to draw the 1. 2. 3. ranking list (false in Manual Full Video mode). */
  showRanking?: boolean;
  /** Reveals ranks from N down to #1 so viewers stay until the finale. */
  countdownReveal?: boolean;
  /** Draws a high-converting Subscribe CTA pill on the final clip. */
  subscribeCta?: boolean;
}

export interface VideoTransform {
  scale?: number;
  offsetX?: number;
  offsetY?: number;
}

export interface Overlay {
  canvas: HTMLCanvasElement;
}

export interface VideoRect {
  mode: "fill" | "fit";
  x: number;
  y: number;
  w: number;
  h: number;
}

let fontsReady: Promise<void> | null = null;
export function ensureFonts(): Promise<void> {
  if (!fontsReady) {
    fontsReady = Promise.all([
      document.fonts.load(`100px ${TITLE_FONT}`, "RANKING 1.2.3."),
      document.fonts.load(`800 56px ${TEXT_FONT}`, "@VividlyVibe Level 1"),
    ]).then(() => undefined);
  }
  return fontsReady;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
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
}

/** Draws the main title centred inside the top black header bar with viral accent highlights. */
function drawHeaderTitle(ctx: CanvasRenderingContext2D, title: string, headerH: number) {
  if (headerH <= 0) return;
  // Solid black header bar at the top of the frame.
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, W, headerH);

  const clean = title.trim();
  if (!clean) return;

  const maxWidth = W - SIDE_MARGIN * 2;
  const maxFont = Math.min(94, Math.max(40, Math.round(headerH * 0.34)));
  let size = maxFont;
  let lines: string[] = [];
  for (; size >= 38; size -= 4) {
    ctx.font = `900 ${size}px ${TEXT_FONT}`;
    lines = wrapLines(ctx, clean, maxWidth);
    if (lines.length <= 2) break;
  }
  size = Math.max(size, 38);
  ctx.font = `900 ${size}px ${TEXT_FONT}`;
  lines = wrapLines(ctx, clean, maxWidth);
  if (lines.length > 2) {
    lines = lines.slice(0, 2);
    let last = lines[1];
    while (last.length > 1 && ctx.measureText(last + "…").width > maxWidth) last = last.slice(0, -1);
    lines[1] = last.trimEnd() + "…";
  }

  const lineHeight = Math.round(size * 1.14);
  const totalH = lines.length * lineHeight;
  let y = Math.round((headerH - totalH) / 2) + 4;

  // Give the title the classic Shorts colour pop: highlight one word per line in red-orange / cyan.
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

    // Highlight last word on line 1 (if 2+ words) and first word on line 2 (matching reference style).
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

/** Draws a bold outlined string with crisp drop shadow for legibility over any video. */
function drawOutlinedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string,
  strokeWidth: number,
) {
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
}

/** Fits a single line of text to maxWidth with ellipsis if needed. */
function truncateToWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + "…").width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out.trimEnd() + "…";
}

/**
 * Renders the 1080x1920 ranking overlay:
 * - Top black header bar with the main title
 * - Left-aligned vertical ranking list (1., 2., 3. ... with per-rank colours)
 *   revealing each clip's text progressively up to activeIndex
 * - Channel handle watermark at bottom-centre (@VividlyVibe)
 */
export function renderOverlay({
  title,
  items,
  activeIndex,
  subtitle = "",
  watermark = CHANNEL_HANDLE,
  headerHeight = HEADER_H,
  showRanking = true,
  countdownReveal = false,
  subscribeCta = true,
}: OverlayInput): Overlay {
  const headerH = Math.max(0, Math.min(560, Math.round(headerHeight)));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  drawHeaderTitle(ctx, title, headerH);

  const count = Math.max(1, items.length);
  // Golden retention progress bar along the bottom edge of the header bar (only when header is visible)
  if (showRanking && headerH >= 16) {
    const progRatio = Math.min(1, Math.max(0.15, (activeIndex + 1) / count));
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fillRect(0, headerH - 8, W, 8);
    const barGrad = ctx.createLinearGradient(0, headerH - 8, Math.round(W * progRatio), headerH - 8);
    barGrad.addColorStop(0, "#FF4B3E");
    barGrad.addColorStop(0.55, "#FFD23F");
    barGrad.addColorStop(1, "#32E632");
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, headerH - 8, Math.round(W * progRatio), 8);
  }
  const useCountdown = showRanking && countdownReveal && count >= 2;
  const isFirstClip = activeIndex === 0;
  const isLastClip = activeIndex === count - 1;

  // Retention hook badge right beneath the header on Clip 1 when using 5 -> 1 countdown.
  if (useCountdown && isFirstClip && count >= 3) {
    const hookText = "WAIT FOR #1 🔥";
    ctx.save();
    ctx.font = `900 36px ${TEXT_FONT}`;
    const tw = ctx.measureText(hookText).width;
    const pillW = Math.round(tw + 52);
    const pillH = 62;
    const pillX = Math.round((W - pillW) / 2);
    const pillY = headerH + 28;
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

  // Scale spacing & font size smoothly when there are many clips (e.g. Top 10+).
  if (showRanking) {
    const listTop = Math.max(150, headerH + 170);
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
      // In countdown mode, clip 0 reveals rank N (bottom row) and the final clip reveals rank 1 (top row)!
      const clipSlot = useCountdown ? count - 1 - i : i;
      const isRevealed = clipSlot <= activeIndex;
      const isCurrent = clipSlot === activeIndex;
      const clipText = (items[clipSlot] ?? "").trim();

      ctx.font = `900 ${numSize}px ${TEXT_FONT}`;
      const numW = ctx.measureText(numStr).width;

      ctx.save();
      if (!isRevealed) ctx.globalAlpha = 0.85;
      drawOutlinedText(ctx, numStr, leftX, rowY, rankColour(rank), Math.max(10, Math.round(numSize * 0.2)));

      if (isRevealed && clipText) {
        ctx.font = `800 ${labelSize}px ${TEXT_FONT}`;
        const label = truncateToWidth(ctx, clipText, maxLabelW);
        const labelX = leftX + numW + 18;
        drawOutlinedText(
          ctx,
          label,
          labelX,
          rowY + 2,
          isCurrent ? "#FFFFFF" : "#F2F2F5",
          Math.max(8, Math.round(labelSize * 0.22)),
        );
      } else if (!isRevealed && useCountdown && rank === 1) {
        // Mystery teaser on #1 keeps viewers watching all the way to the finale.
        ctx.font = `800 ${labelSize}px ${TEXT_FONT}`;
        drawOutlinedText(ctx, "???", leftX + numW + 18, rowY + 2, "#FFD23F", Math.max(8, Math.round(labelSize * 0.2)));
      }
      ctx.restore();
    }
  }

  // Optional burned-in viral subtitle pill in the lower safe zone (above watermark/CTA).
  const showSubCta = subscribeCta && isLastClip && count >= 1;
  const cleanSub = subtitle.trim();
  if (cleanSub) {
    const subMaxW = W - 140;
    const subSize = 46;
    ctx.font = `900 ${subSize}px ${TEXT_FONT}`;
    let subLines = wrapLines(ctx, cleanSub, subMaxW);
    if (subLines.length > 2) {
      subLines = subLines.slice(0, 2);
      subLines[1] = truncateToWidth(ctx, subLines[1], subMaxW);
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
      drawOutlinedText(ctx, line, W / 2, boxY + padY + idx * subLineH, "#FFD23F", 9);
    });
    ctx.restore();
  }

  // High-converting Dual-Platform Follow (TikTok) + Subscribe (YouTube) CTA pill on the finale clip.
  if (showSubCta) {
    const handle = watermark.trim() || CHANNEL_HANDLE;
    const ctaText = `FOLLOW & SUBSCRIBE ${handle} 🔔`;
    ctx.save();
    ctx.font = `900 34px ${TEXT_FONT}`;
    const tw = ctx.measureText(ctaText).width;
    const pillW = Math.min(W - 72, Math.round(tw + 64));
    const pillH = 74;
    const pillX = Math.round((W - pillW) / 2);
    const pillY = H - 395;

    const grad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
    grad.addColorStop(0, "#FE2C55");
    grad.addColorStop(0.55, "#E62117");
    grad.addColorStop(1, "#00B8D9");

    ctx.shadowColor = "rgba(254, 44, 85, 0.5)";
    ctx.shadowBlur = 24;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 999);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "#FFD23F";
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(ctaText, W / 2, pillY + pillH / 2 + 1);

    // Debate & Part 2 prompt boosts comments, TikTok followers & YouTube subscribers.
    ctx.font = `800 30px ${TEXT_FONT}`;
    drawOutlinedText(ctx, "Comment your #1 · Follow for Part 2 👇", W / 2, pillY + pillH + 34, "#FFFFFF", 7);
    ctx.restore();
  } else if (watermark.trim()) {
    // Bottom-centre channel watermark (@VividlyVibe), clear of platform bottom controls.
    const wmSize = 44;
    ctx.font = `900 ${wmSize}px ${TEXT_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    drawOutlinedText(ctx, watermark.trim(), W / 2, H - 250, "#FFFFFF", 10);
  }

  return { canvas };
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/**
 * Places the video cleanly inside the 1080 × (1920 - HEADER_H) area below the top black title bar.
 * - Vertical clips fill the video area cleanly.
 * - Landscape/square clips are fitted in full over a blurred copy of themselves so nothing is cropped.
 */
export function layoutVideo(
  vw: number,
  vh: number,
  headerHeight = HEADER_H,
  transform: VideoTransform = {},
): VideoRect {
  if (!vw || !vh) {
    vw = 1080;
    vh = 1920;
  }
  const headerH = Math.max(0, Math.min(560, Math.round(headerHeight)));
  const areaH = H - headerH;
  const scale = Math.max(0.4, Math.min(2.6, transform.scale ?? 1));
  const offsetX = Math.round(transform.offsetX ?? 0);
  const offsetY = Math.round(transform.offsetY ?? 0);

  const ratio = vw / vh;
  const baseMode: "fill" | "fit" = ratio <= 0.72 ? "fill" : "fit";
  const baseScale = baseMode === "fill" ? Math.max(W / vw, areaH / vh) : Math.min(W / vw, areaH / vh);
  const s = baseScale * scale;
  const w = even(vw * s);
  const h = even(vh * s);
  const x = Math.round((W - w) / 2) + offsetX;
  const y = headerH + Math.round((areaH - h) / 2) + offsetY;
  // Use blurred background whenever the clip doesn't completely cover the video area.
  const coversAll = x <= 0 && y <= headerH && x + w >= W && y + h >= H;
  return {
    mode: coversAll ? "fill" : "fit",
    x,
    y,
    w,
    h,
  };
}

/** Draws one complete frame (used by the live preview). Context must be in 1080x1920 space. */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource | null,
  srcW: number,
  srcH: number,
  rect: VideoRect,
  overlay: HTMLCanvasElement | null,
  blurPx: number,
  headerHeight = HEADER_H,
) {
  const headerH = Math.max(0, Math.min(560, Math.round(headerHeight)));
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, W, H);
  if (source && srcW && srcH) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, headerH, W, H - headerH);
    ctx.clip();
    if (rect.mode === "fit") {
      const areaH = H - headerH;
      const s = Math.max(W / srcW, areaH / srcH);
      const bw = srcW * s;
      const bh = srcH * s;
      ctx.save();
      ctx.filter = `blur(${blurPx}px) brightness(0.55)`;
      ctx.drawImage(source, (W - bw) / 2 - 40, headerH + (areaH - bh) / 2 - 40, bw + 80, bh + 80);
      ctx.restore();
    }
    ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
  }
  if (overlay) ctx.drawImage(overlay, 0, 0);
}
