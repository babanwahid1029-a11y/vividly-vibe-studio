import type { ArtStyleId, CaptionStyleId, ColorGradeId, Episode } from "./types";

export const FACELESS_W = 540;
export const FACELESS_H = 960;
export const SCENE_DURATION = 4; // 4 seconds per beat
export const TOTAL_DURATION = 16; // 4 beats = 16s total

function seededRand(seed: number) {
  let s = (seed % 2147483647) || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawCinematic4K(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sceneIdx: number,
  localT: number,
  seed: number,
) {
  const palettes = [
    ["#140a1e", "#3d1638", "#b45309", "#f59e0b"],
    ["#090d1f", "#1e3a5f", "#c2410c", "#fbbf24"],
    ["#1a0910", "#581c38", "#9a3412", "#fde047"],
    ["#0c1220", "#312e81", "#be185d", "#fb923c"],
  ];
  const pal = palettes[sceneIdx % palettes.length];

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, pal[0]);
  sky.addColorStop(0.38, pal[1]);
  sky.addColorStop(0.74, pal[2]);
  sky.addColorStop(1, "#09070c");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Sun / celestial orb + volumetric god-rays
  const sunX = w * (0.35 + ((sceneIdx * 0.17) % 0.35));
  const sunY = h * 0.32;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, w * 0.65);
  sunGlow.addColorStop(0, "rgba(255, 245, 200, 0.92)");
  sunGlow.addColorStop(0.22, "rgba(251, 191, 36, 0.45)");
  sunGlow.addColorStop(0.6, "rgba(217, 119, 6, 0.12)");
  sunGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h);

  // Rotating volumetric sunbeams
  ctx.save();
  ctx.translate(sunX, sunY);
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + localT * 0.04;
    ctx.rotate(angle);
    const beam = ctx.createLinearGradient(0, 0, 0, h * 0.9);
    beam.addColorStop(0, "rgba(254, 240, 138, 0.14)");
    beam.addColorStop(1, "rgba(254, 240, 138, 0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.lineTo(52, h * 0.85);
    ctx.lineTo(-52, h * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(-angle);
  }
  ctx.restore();

  // Distant mountain range silhouette
  ctx.fillStyle = "rgba(18, 12, 24, 0.72)";
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h * 0.62);
  ctx.lineTo(w * 0.22, h * 0.48);
  ctx.lineTo(w * 0.45, h * 0.58);
  ctx.lineTo(w * 0.72, h * 0.44);
  ctx.lineTo(w, h * 0.57);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Ancient temple columns & monumental silhouette in foreground
  ctx.fillStyle = "#0b0811";
  ctx.fillRect(0, h * 0.74, w, h * 0.26);
  const colCount = 5;
  for (let i = 0; i < colCount; i++) {
    const cx = w * (0.12 + i * 0.19);
    const colH = h * (0.2 + ((i + sceneIdx) % 2) * 0.05);
    ctx.fillRect(cx - 12, h * 0.75 - colH, 24, colH);
    ctx.fillRect(cx - 18, h * 0.75 - colH - 10, 36, 10);
  }

  // Drifting golden embers
  const rand = seededRand(seed + sceneIdx * 37);
  for (let i = 0; i < 42; i++) {
    const px = (rand() * w + localT * (12 + rand() * 18)) % w;
    const py = (rand() * h - localT * (28 + rand() * 44) + h * 2) % h;
    const r = 1.4 + rand() * 3.2;
    ctx.fillStyle = i % 3 === 0 ? "rgba(254, 243, 199, 0.85)" : "rgba(251, 146, 60, 0.7)";
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawDarkRealism(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sceneIdx: number,
  localT: number,
  seed: number,
) {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#05070d");
  bg.addColorStop(0.45, sceneIdx % 2 === 0 ? "#0f172a" : "#1a0b12");
  bg.addColorStop(1, "#030306");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Eerie cold moon & drifting mist
  const moonX = w * (0.72 - (sceneIdx % 2) * 0.42);
  const moonY = h * 0.22;
  const halo = ctx.createRadialGradient(moonX, moonY, 10, moonX, moonY, w * 0.55);
  halo.addColorStop(0, "rgba(226, 232, 240, 0.88)");
  halo.addColorStop(0.18, "rgba(148, 163, 184, 0.28)");
  halo.addColorStop(0.55, "rgba(127, 29, 29, 0.10)");
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // Tall gothic pine forest / corridor silhouettes
  const rand = seededRand(seed + sceneIdx * 51);
  ctx.fillStyle = "#06080f";
  for (let i = 0; i < 16; i++) {
    const tx = (i / 15) * w;
    const tw = 22 + rand() * 32;
    const th = h * (0.45 + rand() * 0.34);
    ctx.beginPath();
    ctx.moveTo(tx, h - th);
    ctx.lineTo(tx - tw, h);
    ctx.lineTo(tx + tw, h);
    ctx.closePath();
    ctx.fill();
  }

  // Flickering flashlight / crimson warning pulse
  const flicker = 0.72 + Math.sin(localT * 14) * 0.08 + Math.cos(localT * 23) * 0.05;
  const beam = ctx.createRadialGradient(w * 0.5, h * 0.58, 8, w * 0.5, h * 0.58, w * 0.52);
  beam.addColorStop(0, `rgba(220, 38, 38, ${0.18 * flicker})`);
  beam.addColorStop(0.5, `rgba(30, 41, 59, ${0.14 * flicker})`);
  beam.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = beam;
  ctx.fillRect(0, 0, w, h);

  // Rolling ground fog bands
  for (let f = 0; f < 4; f++) {
    const fx = ((localT * (18 + f * 7) + f * 170) % (w + 300)) - 150;
    const fy = h * (0.58 + f * 0.09);
    const fog = ctx.createRadialGradient(fx, fy, 20, fx, fy, 210);
    fog.addColorStop(0, "rgba(148, 163, 184, 0.14)");
    fog.addColorStop(1, "rgba(148, 163, 184, 0)");
    ctx.fillStyle = fog;
    ctx.fillRect(0, fy - 210, w, 420);
  }

  // Diagonal rain streaks
  ctx.strokeStyle = "rgba(203, 213, 225, 0.22)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 48; i++) {
    const rx = (rand() * w + localT * 70) % w;
    const ry = (rand() * h + localT * 420) % h;
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 7, ry + 26);
  }
  ctx.stroke();
}

function drawVibrantAnime(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sceneIdx: number,
  localT: number,
  seed: number,
) {
  const sky = ctx.createLinearGradient(0, 0, w * 0.4, h);
  if (sceneIdx % 2 === 0) {
    sky.addColorStop(0, "#12072b");
    sky.addColorStop(0.36, "#4c1d95");
    sky.addColorStop(0.68, "#db2777");
    sky.addColorStop(1, "#0f172a");
  } else {
    sky.addColorStop(0, "#0b102c");
    sky.addColorStop(0.4, "#312e81");
    sky.addColorStop(0.7, "#06b6d4");
    sky.addColorStop(1, "#09090b");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Oversized anime moon / portal ring
  const orbX = w * 0.5;
  const orbY = h * 0.34;
  const glow = ctx.createRadialGradient(orbX, orbY, 24, orbX, orbY, 240);
  glow.addColorStop(0, "rgba(245, 208, 254, 0.95)");
  glow.addColorStop(0.3, "rgba(217, 70, 239, 0.45)");
  glow.addColorStop(0.65, "rgba(56, 189, 248, 0.16)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Crisp cel-shaded skyline towers with neon windows
  const rand = seededRand(seed + sceneIdx * 73);
  for (let i = 0; i < 11; i++) {
    const bw = 42 + rand() * 48;
    const bh = h * (0.24 + rand() * 0.28);
    const bx = i * (w / 10) - 10;
    const by = h - bh;
    ctx.fillStyle = i % 2 === 0 ? "#0d091a" : "#150e2b";
    ctx.fillRect(bx, by, bw, bh);

    // Neon rim + lit windows
    ctx.fillStyle = i % 2 === 0 ? "rgba(34, 211, 238, 0.65)" : "rgba(232, 121, 249, 0.65)";
    ctx.fillRect(bx, by, 3, bh);
    for (let wy = by + 16; wy < h - 40; wy += 24) {
      if (rand() > 0.35) {
        ctx.fillStyle = rand() > 0.5 ? "rgba(56, 189, 248, 0.72)" : "rgba(244, 114, 182, 0.72)";
        ctx.fillRect(bx + 10, wy, bw - 20, 6);
      }
    }
  }

  // Dramatic diagonal speedlines & floating sakura petals
  ctx.save();
  for (let i = 0; i < 28; i++) {
    const px = (rand() * w + localT * (55 + rand() * 45)) % w;
    const py = (rand() * h + localT * (38 + rand() * 40)) % h;
    ctx.translate(px, py);
    ctx.rotate(localT * 1.8 + i);
    ctx.fillStyle = i % 2 === 0 ? "rgba(244, 114, 182, 0.85)" : "rgba(167, 139, 250, 0.85)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  ctx.restore();
}

function drawOilPainting(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sceneIdx: number,
  localT: number,
  seed: number,
) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#1c130d");
  sky.addColorStop(0.35, sceneIdx % 2 === 0 ? "#452715" : "#292524");
  sky.addColorStop(0.68, "#92400e");
  sky.addColorStop(1, "#120c08");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Chiaroscuro warm baroque glow
  const gx = w * 0.52;
  const gy = h * 0.36;
  const warm = ctx.createRadialGradient(gx, gy, 18, gx, gy, w * 0.68);
  warm.addColorStop(0, "rgba(254, 243, 199, 0.82)");
  warm.addColorStop(0.32, "rgba(217, 119, 6, 0.42)");
  warm.addColorStop(0.75, "rgba(69, 26, 3, 0.25)");
  warm.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, w, h);

  // Painterly impasto clouds / brushstrokes
  const rand = seededRand(seed + sceneIdx * 91);
  for (let i = 0; i < 34; i++) {
    const cx = (rand() * w + Math.sin(localT * 0.5 + i) * 10 + w) % w;
    const cy = rand() * h * 0.62;
    const cw = 65 + rand() * 110;
    const ch = 14 + rand() * 24;
    ctx.fillStyle = i % 3 === 0 ? "rgba(253, 230, 138, 0.12)" : "rgba(120, 53, 15, 0.2)";
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, (rand() - 0.5) * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Classical baroque arches & silhouette horizon
  ctx.fillStyle = "#160e09";
  ctx.fillRect(0, h * 0.68, w, h * 0.32);
  ctx.strokeStyle = "rgba(245, 158, 11, 0.28)";
  ctx.lineWidth = 4;
  for (let i = 0; i < 3; i++) {
    const ax = w * (0.2 + i * 0.3);
    ctx.beginPath();
    ctx.arc(ax, h * 0.66, 62, Math.PI, 0);
    ctx.stroke();
  }

  // Subtle canvas linen weave
  ctx.strokeStyle = "rgba(254, 243, 199, 0.035)";
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 12) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

function applyColorGradeOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, grade: ColorGradeId) {
  ctx.save();
  if (grade === "warm-gold") {
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = "rgba(251, 191, 36, 0.26)";
    ctx.fillRect(0, 0, w, h);
  } else if (grade === "cold-noir") {
    ctx.globalCompositeOperation = "color";
    ctx.fillStyle = "rgba(30, 58, 138, 0.32)";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "rgba(180, 195, 220, 0.22)";
    ctx.fillRect(0, 0, w, h);
  } else if (grade === "neon-vivid") {
    ctx.globalCompositeOperation = "overlay";
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "rgba(168, 85, 247, 0.28)");
    grad.addColorStop(1, "rgba(236, 72, 153, 0.28)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else {
    // Cinematic teal & orange subtle contrast grade
    ctx.globalCompositeOperation = "soft-light";
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(14, 165, 233, 0.16)");
    grad.addColorStop(1, "rgba(245, 158, 11, 0.16)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  // Deep cinema vignette
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.28, w * 0.5, h * 0.5, h * 0.66);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.62)");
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

  // Show a punchy 3–4 word rolling window centered around the active spoken word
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

  // Wrap into max 2 lines within safe margins
  const maxW = w - 72;
  const spaceW = Math.max(13, ctx.measureText(" ").width * 1.5);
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

  // Optional container backdrop for Minimal White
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
        const pop = 1.1;
        ctx.translate(cx, y);
        ctx.scale(pop, pop);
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
      ctx.strokeStyle = "rgba(0, 0, 0, 0.94)";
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
  const zoom = 1.0 + beatPct * 0.13;
  const dirX = sceneIdx % 2 === 0 ? 1 : -1;
  const dirY = sceneIdx < 2 ? -1 : 1;
  const panX = dirX * (beatPct - 0.5) * 26;
  const panY = dirY * (beatPct - 0.5) * 18;

  ctx.save();
  ctx.clearRect(0, 0, w, h);
  ctx.translate(w / 2 + panX, h / 2 + panY);
  ctx.scale(zoom, zoom);
  ctx.translate(-w / 2, -h / 2);

  if (episode.artStyle === "cinematic-4k") {
    drawCinematic4K(ctx, w, h, sceneIdx, localT, episode.seed);
  } else if (episode.artStyle === "dark-realism") {
    drawDarkRealism(ctx, w, h, sceneIdx, localT, episode.seed);
  } else if (episode.artStyle === "vibrant-anime") {
    drawVibrantAnime(ctx, w, h, sceneIdx, localT, episode.seed);
  } else {
    drawOilPainting(ctx, w, h, sceneIdx, localT, episode.seed);
  }
  ctx.restore();

  // Live color grade + vignette
  applyColorGradeOverlay(ctx, w, h, episode.colorGrade);

  // Scene cut flash transition during first 0.28s of beats 2, 3, 4 (and crisp opening fade)
  if (localT < 0.28) {
    const alpha = (1 - localT / 0.28) * (sceneIdx === 0 ? 0.35 : 0.65);
    ctx.fillStyle = sceneIdx === 0 ? `rgba(9, 9, 11, ${alpha})` : `rgba(217, 70, 239, ${alpha * 0.45})`;
    ctx.fillRect(0, 0, w, h);
    if (sceneIdx > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.5})`;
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
    ctx.fillStyle = "rgba(255, 255, 255, 0.52)";
    ctx.fillText("FacelessStudio · @VividlyVibe", w / 2, h - 42);
    ctx.restore();
  }
}

export function renderStaticPreviewDataUrl(
  episode: Pick<Episode, "artStyle" | "captionStyle" | "colorGrade" | "scenes" | "seed" | "title">,
  artStyleOverride?: ArtStyleId,
): string {
  const c = document.createElement("canvas");
  c.width = 270;
  c.height = 480;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  ctx.save();
  ctx.scale(0.5, 0.5);
  // Temporarily render at logical 540x960 scaled into 270x480
  const off = document.createElement("canvas");
  off.width = FACELESS_W;
  off.height = FACELESS_H;
  const octx = off.getContext("2d");
  if (octx) {
    renderEpisodeFrame(
      octx,
      { ...episode, artStyle: artStyleOverride || episode.artStyle },
      1.6,
      { showCaptions: false, showWatermark: false },
    );
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(off, 0, 0, 270, 480);
  }
  ctx.restore();
  return c.toDataURL("image/jpeg", 0.84);
}
