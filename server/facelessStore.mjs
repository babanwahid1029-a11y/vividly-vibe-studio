import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AUTOPILOT_DIR, ensureAutopilotDirs } from "./autopilotStore.mjs";

export const FACELESS_CONFIG_PATH = join(AUTOPILOT_DIR, "faceless-config.json");
export const FACELESS_HISTORY_PATH = join(AUTOPILOT_DIR, "faceless-history.json");
export const FACELESS_TTS_CACHE_DIR = join(AUTOPILOT_DIR, "faceless-tts-cache");
export const FACELESS_VOICES_DIR = join(AUTOPILOT_DIR, "faceless-voices");
export const FACELESS_ART_CACHE_DIR = join(AUTOPILOT_DIR, "faceless-art-cache");

export const DEFAULT_FACELESS_CONFIG = {
  niches: ["Mythology", "Scary Stories", "Anime Stories", "History", "Famous Heists", "Viral Stories"],
  artStyle: "auto", // "auto" matches bespoke 9:16 art & CC0 scene photography to each story
  captionStyle: "auto",
  colorGrade: "auto",
  voicePersona: "auto",
  musicTrack: "auto",
  musicVolume: 0.28,
  voiceVolume: 1.0,
  sfxEnabled: true,
  tiktokViralSound: true,
  tiktokViralSoundDb: -24,
  tiktokViralSoundQuery: "",
  multiPartSeries: true, // Auto-splits every story into Part 1 -> Part 2 -> Part 3 Finale!
  partsPerStory: 3,
  customHashtags: "#kurd #slemany #kurdistan #erbil #hawler #suli #suly",
  watermark: "@VividlyVibe",
  youtubeChannelHandle: "@VividlyVibe-16",
  platforms: {
    youtube: true,
    tiktok: true,
  },
  visibility: "public",
  madeForKids: false,
  autoPublishAfterRender: false,
  schedule: {
    enabled: false, // Starts OFF until user inspects & flips ON
    minPerDay: 6,
    maxPerDay: 10,
    windowStart: "14:00",
    windowEnd: "02:30",
    todayDate: null,
    todaySlots: [],
    completedSlots: [],
  },
};

export function ensureFacelessDirs() {
  ensureAutopilotDirs();
  for (const d of [FACELESS_TTS_CACHE_DIR, FACELESS_VOICES_DIR, FACELESS_ART_CACHE_DIR]) {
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
        activeArc: parsed.activeArc || null,
        customQueue: Array.isArray(parsed.customQueue) ? parsed.customQueue : [],
        runs: Array.isArray(parsed.runs) ? parsed.runs : [],
      };
    }
  } catch {
    /* ignore */
  }
  return { usedTitles: [], activeArc: null, customQueue: [], runs: [] };
}

export function enqueueFacelessCustomParts(parts = []) {
  ensureFacelessDirs();
  const cur = loadFacelessHistory();
  const existing = Array.isArray(cur.customQueue) ? cur.customQueue : [];
  cur.customQueue = [...existing, ...parts].slice(0, 60);
  writeFileSync(FACELESS_HISTORY_PATH, JSON.stringify(cur, null, 2), "utf8");
  return cur.customQueue;
}

export function shiftFacelessCustomPart() {
  ensureFacelessDirs();
  const cur = loadFacelessHistory();
  const existing = Array.isArray(cur.customQueue) ? cur.customQueue : [];
  if (!existing.length) return null;
  const next = existing.shift();
  cur.customQueue = existing;
  writeFileSync(FACELESS_HISTORY_PATH, JSON.stringify(cur, null, 2), "utf8");
  return next;
}

export function clearFacelessCustomQueue() {
  ensureFacelessDirs();
  const cur = loadFacelessHistory();
  cur.customQueue = [];
  writeFileSync(FACELESS_HISTORY_PATH, JSON.stringify(cur, null, 2), "utf8");
  return cur.customQueue;
}

export function saveFacelessActiveArc(activeArc) {
  ensureFacelessDirs();
  const cur = loadFacelessHistory();
  cur.activeArc = activeArc;
  writeFileSync(FACELESS_HISTORY_PATH, JSON.stringify(cur, null, 2), "utf8");
  return cur;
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
