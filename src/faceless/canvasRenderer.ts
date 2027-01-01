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
  "3d-pixar": "myth",
  "3d-lego": "anime",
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
  const words = scriptLine
    .replace(/[—–]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((wd) => wd && !/^[-—–•|]+$/.test(wd));
  if (!words.length) return;

  // Punctuation- and syllable-weighted word progression so browser preview captions stay tightly locked to spoken rhythm
  const weights = words.map((wd) => {
    const core = wd.replace(/[^a-zA-Z0-9]/g, "");
    const digits = (core.match(/\d/g) || []).length;
    const pause = /[.!?]["'”’]?$/.test(wd) ? 4.5 : /[,;:]["'”’]?$/.test(wd) ? 2.2 : 0;
    return Math.max(2.5, core.length + digits * 2.0 + 1.4) + pause;
  });
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  const target = Math.min(0.999, Math.max(0, localT / (SCENE_DURATION * 0.94))) * totalW;
  let acc = 0;
  let activeWordIdx = words.length - 1;
  for (let i = 0; i < words.length; i++) {
    acc += weights[i];
    if (target < acc) {
      activeWordIdx = i;
      break;
    }
  }

  const chunkSize = 3;
  const chunkIdx = Math.floor(activeWordIdx / chunkSize);
  const start = chunkIdx * chunkSize;
  const visible = words.slice(start, start + chunkSize);
  const activeInChunk = activeWordIdx - start;

  const fontFamily = '"Inter Variable", "Inter", system-ui, sans-serif';
  const uppercase = style === "bold-yellow" || style === "neon-violet" || style === "crimson-thriller";
  const displayWords = visible.map((wd) => (uppercase ? wd.toUpperCase() : wd));

  ctx.save();
  const baseSize = style === "minimal-white" ? 29 : 33;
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

/**
 * Real-time 3D Procedural Animation Engine (Zero Credits, Runs Locally at 60fps!):
 * Renders true 3D perspective-projected floating geometry, volumetric rim-lit spheres/portals (Pixar 3D)
 * or glossy 3D isometric stacked bricks (Lego 3D) with orbiting 3D camera choreography!
 */
function draw3DAnimatedScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  artStyle: "3d-pixar" | "3d-lego",
  sceneIdx: number,
  localT: number,
  seed: number,
) {
  const rand = seededRand(seed + sceneIdx * 71);
  const cx = w / 2;
  const cy = h * 0.44;
  const fov = 560;

  // Rich 3D Studio Backdrop with volumetric horizon glow
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  if (artStyle === "3d-pixar") {
    const sets = [
      ["#0c1445", "#2d1b69", "#7c3aed", "#f472b6"],
      ["#071d35", "#0f4c75", "#3282b8", "#fbbf24"],
      ["#1a0b2e", "#4c1d95", "#be185d", "#38bdf8"],
      ["#091e2c", "#1e3a5f", "#6d28d9", "#f59e0b"],
    ];
    const pal = sets[sceneIdx % sets.length];
    sky.addColorStop(0, pal[0]);
    sky.addColorStop(0.4, pal[1]);
    sky.addColorStop(0.75, pal[2]);
    sky.addColorStop(1, "#09090b");
  } else {
    sky.addColorStop(0, "#101835");
    sky.addColorStop(0.45, "#1e3a8a");
    sky.addColorStop(0.78, "#f59e0b");
    sky.addColorStop(1, "#0f172a");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Volumetric 3D studio rim-light aura
  const aura = ctx.createRadialGradient(cx, cy, 18, cx, cy, w * 0.68);
  aura.addColorStop(0, artStyle === "3d-pixar" ? "rgba(244, 114, 182, 0.45)" : "rgba(250, 204, 21, 0.42)");
  aura.addColorStop(0.45, artStyle === "3d-pixar" ? "rgba(139, 92, 246, 0.22)" : "rgba(59, 130, 246, 0.22)");
  aura.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);

  // 3D perspective floor grid receding to horizon
  ctx.save();
  ctx.strokeStyle = artStyle === "3d-pixar" ? "rgba(167, 139, 250, 0.22)" : "rgba(251, 191, 36, 0.25)";
  ctx.lineWidth = 1.4;
  for (let gz = 1; gz <= 10; gz++) {
    const z = gz * 90 - ((localT * 65) % 90);
    if (z <= 10) continue;
    const py = cy + (260 * fov) / (z + 240);
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
    ctx.stroke();
  }
  for (let gx = -6; gx <= 6; gx++) {
    ctx.beginPath();
    ctx.moveTo(cx + gx * 28, cy + 75);
    ctx.lineTo(cx + gx * 165, h);
    ctx.stroke();
  }
  ctx.restore();

  // 3D Orbiting Objects sorted back-to-front (Painter's Z-buffer!)
  const items: Array<{ x: number; y: number; z: number; size: number; color: string; highlight: string; kind: number }> = [];
  const colors =
    artStyle === "3d-pixar"
      ? [
          ["#8b5cf6", "#f5d0fe"],
          ["#06b6d4", "#cffafe"],
          ["#ec4899", "#fbcfe8"],
          ["#f59e0b", "#fef3c7"],
        ]
      : [
          ["#ef4444", "#fca5a5"],
          ["#facc15", "#fef08a"],
          ["#3b82f6", "#93c5fd"],
          ["#22c55e", "#86efac"],
        ];

  const count = artStyle === "3d-pixar" ? 18 : 16;
  for (let i = 0; i < count; i++) {
    const orbitR = 75 + rand() * 195;
    const baseAngle = rand() * Math.PI * 2 + localT * (0.45 + (i % 3) * 0.16) * (i % 2 === 0 ? 1 : -1);
    const x = Math.cos(baseAngle) * orbitR;
    const z = Math.sin(baseAngle) * orbitR + 280;
    const y = (rand() - 0.5) * 320 + Math.sin(localT * 1.9 + i) * 24;
    const c = colors[i % colors.length];
    items.push({ x, y, z, size: 28 + rand() * 44, color: c[0], highlight: c[1], kind: i % 3 });
  }
  // Center hero 3D focal monument / glowing portal sphere
  items.push({
    x: 0,
    y: -16 + Math.sin(localT * 2.2) * 14,
    z: 250,
    size: 112,
    color: artStyle === "3d-pixar" ? "#a855f7" : "#facc15",
    highlight: "#ffffff",
    kind: 99,
  });

  items.sort((a, b) => b.z - a.z);

  for (const obj of items) {
    const scale = fov / Math.max(80, obj.z);
    const sx = cx + obj.x * scale;
    const sy = cy + obj.y * scale;
    const r = obj.size * scale;

    ctx.save();
    if (artStyle === "3d-pixar") {
      // Glossy Pixar 3D shaded orb / crystal with specular highlight & rim bounce light
      const g = ctx.createRadialGradient(sx - r * 0.32, sy - r * 0.34, r * 0.08, sx, sy, r);
      g.addColorStop(0, obj.highlight);
      g.addColorStop(0.35, obj.color);
      g.addColorStop(1, "#0b0718");
      ctx.shadowColor = obj.color;
      ctx.shadowBlur = obj.kind === 99 ? 36 : 16;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();

      // Orbiting golden 3D ring on hero sphere
      if (obj.kind === 99) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(253, 224, 71, 0.85)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(sx, sy, r * 1.48, r * 0.38, Math.sin(localT) * 0.35, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      // Glossy 3D isometric Lego brick with top face, left/right shaded faces & top studs!
      const bw = r * 1.25;
      const bh = r * 0.78;
      // Front-left face
      ctx.fillStyle = obj.color;
      ctx.fillRect(sx - bw / 2, sy - bh / 2, bw, bh);
      // Top illuminated bevel face
      ctx.fillStyle = obj.highlight;
      ctx.beginPath();
      ctx.moveTo(sx - bw / 2, sy - bh / 2);
      ctx.lineTo(sx - bw * 0.32, sy - bh * 0.78);
      ctx.lineTo(sx + bw * 0.68, sy - bh * 0.78);
      ctx.lineTo(sx + bw / 2, sy - bh / 2);
      ctx.closePath();
      ctx.fill();
      // Right shadow face
      ctx.fillStyle = "rgba(0,0,0,0.34)";
      ctx.beginPath();
      ctx.moveTo(sx + bw / 2, sy - bh / 2);
      ctx.lineTo(sx + bw * 0.68, sy - bh * 0.78);
      ctx.lineTo(sx + bw * 0.68, sy + bh * 0.22);
      ctx.lineTo(sx + bw / 2, sy + bh / 2);
      ctx.closePath();
      ctx.fill();
      // Classic 3D cylindrical brick studs on top
      ctx.fillStyle = obj.color;
      for (const offset of [-bw * 0.16, bw * 0.26]) {
        ctx.beginPath();
        ctx.ellipse(sx + offset, sy - bh * 0.66, bw * 0.14, bh * 0.11, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

export function renderEpisodeFrame(
  ctx: CanvasRenderingContext2D,
  episode: Pick<Episode, "artStyle" | "captionStyle" | "colorGrade" | "scenes" | "seed" | "title" | "partNumber" | "totalParts">,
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

  if (episode.artStyle === "3d-pixar" || episode.artStyle === "3d-lego") {
    draw3DAnimatedScene(ctx, w, h, episode.artStyle, sceneIdx, localT, episode.seed);
  } else {
    ctx.translate(w / 2 + panX, h / 2 + panY);
    ctx.scale(zoom, zoom);
    ctx.translate(-w / 2, -h / 2);

    const img = getLoadedSceneImage(episode.artStyle, sceneIdx);
    if (img) {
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
  }
  ctx.restore();

  // Floating atmospheric particles over the scene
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

  // Multi-Part Series Badge ("PART 1 / 3") in upper-left safe zone
  if (episode.partNumber && episode.totalParts && episode.totalParts > 1) {
    ctx.save();
    const label =
      episode.partNumber === episode.totalParts
        ? `PART ${episode.partNumber} · FINALE`
        : `PART ${episode.partNumber} OF ${episode.totalParts}`;
    ctx.font = '900 18px "Inter Variable", "Inter", system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(139, 92, 246, 0.92)";
    ctx.beginPath();
    ctx.roundRect(24, 68, tw + 26, 34, 999);
    ctx.fill();
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(label, 37, 85);
    ctx.restore();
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
