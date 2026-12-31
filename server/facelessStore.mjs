import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AUTOPILOT_DIR, ensureAutopilotDirs } from "./autopilotStore.mjs";

export const FACELESS_CONFIG_PATH = join(AUTOPILOT_DIR, "faceless-config.json");
export const FACELESS_HISTORY_PATH = join(AUTOPILOT_DIR, "faceless-history.json");
export const FACELESS_TTS_CACHE_DIR = join(AUTOPILOT_DIR, "faceless-tts-cache");
export const FACELESS_VOICES_DIR = join(AUTOPILOT_DIR, "faceless-voices");

export const DEFAULT_FACELESS_CONFIG = {
  niches: ["Mythology", "Scary Stories", "Anime Stories", "History", "Famous Heists", "Viral Stories"],
  artStyle: "auto", // "auto" rotates per niche, or fixed "cinematic-4k" | "dark-realism" | "vibrant-anime" | "oil-painting"
  captionStyle: "bold-yellow",
  colorGrade: "auto", // "auto" | "cinematic" | "warm-gold" | "cold-noir" | "neon-vivid"
  voicePersona: "deep-cinematic", // "deep-cinematic" | "suspense" | "viral-hook" | "documentary" | "warm-storyteller" | "my-voice"
  musicTrack: "auto", // "auto" | "olympus-rise" | "midnight-fog" | "tokyo-2am" | "momentum-hook" | "lost-horizon"
  musicVolume: 0.28,
  voiceVolume: 1.0,
  sfxEnabled: true,
  customHashtags: "#kurd #slemany #kurdistan #erbil #hawler #suli #suly",
  watermark: "@VividlyVibe",
  youtubeChannelHandle: "@VividlyVibe-16",
  platforms: {
    youtube: true,
    tiktok: true,
  },
  visibility: "public",
  madeForKids: false,
  autoPublishAfterRender: false, // Preview-first by default until user confirms audio & style!
  schedule: {
    enabled: false, // Starts OFF until user inspects test episode and turns ON!
    minPerDay: 2,
    maxPerDay: 4,
    windowStart: "16:00",
    windowEnd: "02:30",
    todayDate: null,
    todaySlots: [],
    completedSlots: [],
  },
};

export function ensureFacelessDirs() {
  ensureAutopilotDirs();
  for (const d of [FACELESS_TTS_CACHE_DIR, FACELESS_VOICES_DIR]) {
    if (!existsSync(d)) mkdirSync(d, { recursive: true });
  }
}

export function loadFacelessConfig() {
  ensureFacelessDirs();
  try {
    if (existsSync(FACELESS_CONFIG_PATH)) {
      const parsed = JSON.parse(readFileSync(FACELESS_CONFIG_PATH, "utf8"));
      return {
        ...DEFAULT_FACELESS_CONFIG,
        ...parsed,
        platforms: { ...DEFAULT_FACELESS_CONFIG.platforms, ...(parsed.platforms || {}) },
        schedule: { ...DEFAULT_FACELESS_CONFIG.schedule, ...(parsed.schedule || {}) },
      };
    }
  } catch {
    /* ignore */
  }
  return structuredClone(DEFAULT_FACELESS_CONFIG);
}

export function saveFacelessConfig(partial) {
  ensureFacelessDirs();
  const cur = loadFacelessConfig();
  const next = {
    ...cur,
    ...partial,
    platforms: { ...cur.platforms, ...(partial.platforms || {}) },
    schedule: { ...cur.schedule, ...(partial.schedule || {}) },
  };
  writeFileSync(FACELESS_CONFIG_PATH, JSON.stringify(next, null, 2), "utf8");
  return next;
}

export function loadFacelessHistory() {
  ensureFacelessDirs();
  try {
    if (existsSync(FACELESS_HISTORY_PATH)) {
      const parsed = JSON.parse(readFileSync(FACELESS_HISTORY_PATH, "utf8"));
      return {
        usedTitles: Array.isArray(parsed.usedTitles) ? parsed.usedTitles : [],
        runs: Array.isArray(parsed.runs) ? parsed.runs : [],
      };
    }
  } catch {
    /* ignore */
  }
  return { usedTitles: [], runs: [] };
}

export function upsertFacelessRun(record) {
  ensureFacelessDirs();
  const cur = loadFacelessHistory();
  const idx = cur.runs.findIndex((r) => r.id === record.id);
  if (idx >= 0) cur.runs[idx] = { ...cur.runs[idx], ...record };
  else cur.runs.unshift(record);
  cur.runs = cur.runs.slice(0, 40);
  if (record.title && !cur.usedTitles.includes(record.title)) {
    cur.usedTitles.unshift(record.title);
    cur.usedTitles = cur.usedTitles.slice(0, 80);
  }
  writeFileSync(FACELESS_HISTORY_PATH, JSON.stringify(cur, null, 2), "utf8");
  return cur;
}
