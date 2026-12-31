import type { ArtStyleId, CaptionStyleId, ColorGradeId, Episode } from "./types";

export const FACELESS_W = 540;
export const FACELESS_H = 960;
export const SCENE_DURATION = 4; // 4 seconds per beat
export const TOTAL_DURATION = 16; // 4 beats = 16s total

const ART_PREFIX_MAP: Record<ArtStyleId, string> = {
  "cinematic-4k": "myth",
  "dark-realism": "scary",
  "vibrant-anime": "anime",
  "oil-painting": "history",
};

export function getSceneImageUrl(artStyle: ArtStyleId, sceneIdx: number): string {
  const prefix = ART_PREFIX_MAP[artStyle] || "myth";
  const num = (Math.abs(sceneIdx) % 4) + 1;
  return `${import.meta.env.BASE_URL}faceless-art/${prefix}-${num}.jpg`;
}

// Preloaded real AI scene image cache so 60fps Ken Burns canvas playback is silky smooth
const imageCache = new Map<string, HTMLImageElement>();
const loadListeners = new Set<() => void>();

export function onSceneArtLoaded(cb: () => void): () => void {
  loadListeners.add(cb);
  return () => loadListeners.delete(cb);
}

function getLoadedSceneImage(artStyle: ArtStyleId, sceneIdx: number): HTMLImageElement | null {
  const url = getSceneImageUrl(artStyle, sceneIdx);
  let img = imageCache.get(url);
  if (!img) {
    img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      loadListeners.forEach((fn) => fn());
    };
    img.src = url;
    imageCache.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function preloadEpisodeArt(artStyle: ArtStyleId): void {
  for (let i = 0; i < 4; i++) getLoadedSceneImage(artStyle, i);
}

function seededRand(seed: number) {
  let s = (seed % 2147483647) || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawAtmosphericParticles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  artStyle: ArtStyleId,
  localT: number,
  seed: number,
) {
  const rand = seededRand(seed);
  ctx.save();
  if (artStyle === "cinematic-4k") {
    for (let i = 0; i < 28; i++) {
      const px = (rand() * w + localT * (10 + rand() * 16)) % w;
      const py = (rand() * h - localT * (26 + rand() * 38) + h * 2) % h;
      const r = 1.2 + rand() * 2.6;
      ctx.fillStyle = i % 3 === 0 ? "rgba(254, 243, 199, 0.72)" : "rgba(251, 146, 60, 0.55)";
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (artStyle === "dark-realism") {
    ctx.strokeStyle = "rgba(203, 213, 225, 0.24)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < 38; i++) {
      const rx = (rand() * w + localT * 50) % w;
      const ry = (rand() * h + localT * 380) % h;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6, ry + 22);
    }
    ctx.stroke();
  } else if (artStyle === "vibrant-anime") {
    for (let i = 0; i < 22; i++) {
      const px = (rand() * w + localT * (48 + rand() * 35)) % w;
      const py = (rand() * h + localT * (30 + rand() * 34)) % h;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(localT * 1.6 + i);
      ctx.fillStyle = i % 2 === 0 ? "rgba(244, 114, 182, 0.75)" : "rgba(167, 139, 250, 0.72)";
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else {
    for (let i = 0; i < 22; i++) {
      const px = (rand() * w + Math.sin(localT + i) * 14 + w) % w;
      const py = (rand() * h - localT * 14 + h * 2) % h;
      ctx.fillStyle = "rgba(254, 243, 199, 0.32)";
      ctx.beginPath();
      ctx.arc(px, py, 1.5 + rand() * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function applyColorGradeOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, grade: ColorGradeId) {
  ctx.save();
  if (grade === "warm-gold") {
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = "rgba(251, 191, 36, 0.22)";
    ctx.fillRect(0, 0, w, h);
  } else if (grade === "cold-noir") {
    ctx.globalCompositeOperation = "color";
    ctx.fillStyle = "rgba(30, 58, 138, 0.24)";
    ctx.fillRect(0, 0, w, h);
  } else if (grade === "neon-vivid") {
    ctx.globalCompositeOperation = "overlay";
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "rgba(168, 85, 247, 0.22)");
    grad.addColorStop(1, "rgba(236, 72, 153, 0.22)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.globalCompositeOperation = "soft-light";
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(14, 165, 233, 0.12)");
    grad.addColorStop(1, "rgba(245, 158, 11, 0.12)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  // Deep cinema vignette for crisp caption legibility
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.26, w * 0.5, h * 0.5, h * 0.68);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.58)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

function drawAnimatedCaptions(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scriptLine: string,
  localT: number,
  style: CaptionStyleId,
) {
  const words = scriptLine.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return;

  const progress = Math.min(0.999, Math.max(0, localT / SCENE_DURATION));
  const activeWordIdx = Math.min(words.length - 1, Math.floor(progress * words.length));

  const chunkSize = 4;
  const chunkIdx = Math.floor(activeWordIdx / chunkSize);
  const start = chunkIdx * chunkSize;
  const visible = words.slice(start, start + chunkSize);
  const activeInChunk = activeWordIdx - start;

  const fontFamily = '"Inter Variable", "Inter", system-ui, sans-serif';
  const uppercase = style === "bold-yellow" || style === "neon-violet" || style === "crimson-thriller";
  const displayWords = visible.map((wd) => (uppercase ? wd.toUpperCase() : wd));

  ctx.save();
  const baseSize = style === "minimal-white" ? 30 : 34;
  ctx.font = `${style === "minimal-white" ? 700 : 900} ${baseSize}px ${fontFamily}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  const maxW = w - 72;
  const spaceW = Math.max(14, ctx.measureText(" ").width * 1.55);
  const lines: Array<Array<{ text: string; active: boolean; width: number }>> = [[]];
  let curW = 0;

  displayWords.forEach((text, i) => {
    const ww = ctx.measureText(text).width;
    if (curW > 0 && curW + spaceW + ww > maxW && lines.length < 2) {
      lines.push([]);
      curW = 0;
    }
    lines[lines.length - 1].push({ text, active: i === activeInChunk, width: ww });
    curW += (curW > 0 ? spaceW : 0) + ww;
  });

  const lineH = baseSize * 1.38;
  const blockH = lines.length * lineH;
  const centerY = h * 0.72;
  const startY = centerY - blockH / 2 + lineH / 2;

  if (style === "minimal-white") {
    const widest = Math.max(
      ...lines.map((ln) => ln.reduce((a, b) => a + b.width, 0) + spaceW * Math.max(0, ln.length - 1)),
    );
    const padX = 22;
    const padY = 14;
    ctx.fillStyle = "rgba(9, 9, 11, 0.72)";
    ctx.beginPath();
    ctx.roundRect((w - widest) / 2 - padX, centerY - blockH / 2 - padY, widest + padX * 2, blockH + padY * 2, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  lines.forEach((line, lIdx) => {
    const totalW = line.reduce((a, b) => a + b.width, 0) + spaceW * Math.max(0, line.length - 1);
    let x = (w - totalW) / 2;
    const y = startY + lIdx * lineH;

    line.forEach((token) => {
      const cx = x + token.width / 2;
      ctx.save();
      if (token.active) {
        ctx.translate(cx, y);
        ctx.scale(1.06, 1.06);
        ctx.translate(-cx, -y);
      }

      if (style === "neon-violet" && token.active) {
        ctx.fillStyle = "rgba(139, 92, 246, 0.94)";
        ctx.shadowColor = "rgba(217, 70, 239, 0.85)";
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.roundRect(x - 10, y - baseSize * 0.62, token.width + 20, baseSize * 1.24, 10);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      ctx.lineJoin = "round";
      ctx.lineWidth = style === "minimal-white" ? 4 : 7;
      ctx.strokeStyle = "rgba(0, 0, 0, 0.95)";
      ctx.strokeText(token.text, x, y);

      if (style === "bold-yellow") {
        ctx.fillStyle = token.active ? "#fde047" : "#ffffff";
      } else if (style === "neon-violet") {
        ctx.fillStyle = token.active ? "#ffffff" : "#e4e4e7";
      } else if (style === "crimson-thriller") {
        ctx.fillStyle = token.active ? "#ef4444" : "#f4f4f5";
      } else {
        ctx.fillStyle = token.active ? "#a78bfa" : "#ffffff";
      }

      ctx.fillText(token.text, x, y);
      ctx.restore();
      x += token.width + spaceW;
    });
  });

  ctx.restore();
}

export function renderEpisodeFrame(
  ctx: CanvasRenderingContext2D,
  episode: Pick<Episode, "artStyle" | "captionStyle" | "colorGrade" | "scenes" | "seed" | "title">,
  currentTimeSec: number,
  options?: { showCaptions?: boolean; showWatermark?: boolean },
) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const clamped = Math.max(0, Math.min(TOTAL_DURATION - 0.001, currentTimeSec));
  const sceneIdx = Math.min(3, Math.floor(clamped / SCENE_DURATION));
  const localT = clamped - sceneIdx * SCENE_DURATION;
  const beatPct = localT / SCENE_DURATION;

  // Smooth Ken Burns slow zoom & pan alternating direction per beat
  const zoom = 1.02 + beatPct * 0.13;
  const dirX = sceneIdx % 2 === 0 ? 1 : -1;
  const dirY = sceneIdx < 2 ? -1 : 1;
  const panX = dirX * (beatPct - 0.5) * 28;
  const panY = dirY * (beatPct - 0.5) * 20;

  ctx.save();
  ctx.clearRect(0, 0, w, h);
  ctx.translate(w / 2 + panX, h / 2 + panY);
  ctx.scale(zoom, zoom);
  ctx.translate(-w / 2, -h / 2);

  const img = getLoadedSceneImage(episode.artStyle, sceneIdx);
  if (img) {
    // Cover-fit real photorealistic 9:16 AI scene image cleanly
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else {
    const fallback = ctx.createLinearGradient(0, 0, 0, h);
    fallback.addColorStop(0, "#18181b");
    fallback.addColorStop(0.5, "#3b0764");
    fallback.addColorStop(1, "#09090b");
    ctx.fillStyle = fallback;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  // Floating atmospheric particles over the real AI scene
  drawAtmosphericParticles(ctx, w, h, episode.artStyle, localT, episode.seed + sceneIdx * 37);

  // Live color grade + vignette
  applyColorGradeOverlay(ctx, w, h, episode.colorGrade);

  // Crisp scene cut flash transition
  if (localT < 0.28) {
    const alpha = (1 - localT / 0.28) * (sceneIdx === 0 ? 0.32 : 0.62);
    ctx.fillStyle = sceneIdx === 0 ? `rgba(9, 9, 11, ${alpha})` : `rgba(217, 70, 239, ${alpha * 0.38})`;
    ctx.fillRect(0, 0, w, h);
    if (sceneIdx > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.45})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // Real-time word-by-word animated captions
  if (options?.showCaptions !== false) {
    drawAnimatedCaptions(ctx, w, h, episode.scenes[sceneIdx] || episode.title, localT, episode.captionStyle);
  }

  // Subtle brand stamp
  if (options?.showWatermark !== false) {
    ctx.save();
    ctx.font = '700 16px "Inter Variable", "Inter", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255, 255, 255, 0.62)";
    ctx.fillText("FacelessStudio · @VividlyVibe", w / 2, h - 42);
    ctx.restore();
  }
}

export function renderStaticPreviewDataUrl(
  episode: Pick<Episode, "artStyle" | "captionStyle" | "colorGrade" | "scenes" | "seed" | "title">,
  artStyleOverride?: ArtStyleId,
): string {
  return getSceneImageUrl(artStyleOverride || episode.artStyle, 0);
}
