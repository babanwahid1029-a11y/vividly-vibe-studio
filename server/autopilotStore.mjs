import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const AUTOPILOT_DIR = join(root, ".autopilot");
export const CHROME_PROFILE_DIR = join(
  process.env.LOCALAPPDATA || homedir(),
  "RankingShortsMaker",
  "chrome-profile",
);
export const CLIPS_DIR = join(AUTOPILOT_DIR, "clips");
export const EXPORTS_DIR = join(AUTOPILOT_DIR, "exports");
export const BRAND_DIR = join(root, "public", "brand");

const CONFIG_PATH = join(AUTOPILOT_DIR, "config.json");
const HISTORY_PATH = join(AUTOPILOT_DIR, "history.json");

export const DEFAULT_CONFIG = {
  referenceChannels: [
    "https://www.youtube.com/@TrashTierLoL",
    "https://www.youtube.com/@ZeekerShorts/shorts",
    "https://www.youtube.com/@ItsRankVault/shorts",
    "https://www.youtube.com/@MrPurifiedWater/shorts",
    "https://www.youtube.com/@RankGodsss/shorts",
    "https://www.tiktok.com/@theburntpeanut",
    "https://www.tiktok.com/@adoseofthepeanut",
    "https://www.tiktok.com/@burntpeanutanimated",
    "https://www.tiktok.com/@thecozyclipss",
  ],
  referenceCreators: [
    "KIMPRO",
    "Alan's Universe",
    "Topper Guild",
    "KL BRO Biju Rithvik",
    "ZAMZAM BROTHERS OFFICIAL",
    "Anaya Kandhal",
    "Shorts Break",
    "Daniel LaBelle",
    "Zack D. Films",
    "Mr DegrEE",
    "Aditya reacting boy",
    "Ray William Johnson",
    "Dylan Page",
    "Law By Mike",
    "FunnyRanking",
    "MrBeast",
    "Stokes Twins",
    "IShowSpeed",
    "Zach King",
    "Colin Amazing",
  ],
  targetRegions: ["US", "GB", "CA"],
  videoLanguage: "English (United States)",
  youtubeChannelHandle: "@VividlyVibe-16",
  customHashtags: "#kurd #slemany #kurdistan #erbil #hawler #suli #suly",
  rankingReferences: [
    "Ranking Top Tier Trash (@TopTierTrash-555)",
    "trashTier_5 (@trashTierlol_5)",
    "FunnyRanking (@FunnyRanking0-0)",
    "Tier List Daily",
    "F-Tier Moments",
    "Ranked Clips",
    "S-Tier Viral",
    "Top 5 Trash",
    "Rangzilla",
    "Daily Ranker",
    "Nish Mikael",
    "MrGenMind",
    "Flavas",
    "Verusi",
    "Slam Dunk",
    "Moody",
    "One Wild Story",
    "Mass Effects",
    "Clip Roaster",
    "Fail Ranker",
  ],
  topics: [
    "Funny Dodgeball Fails",
    "Best Ankle Breaker Moments",
    "Funniest Mascot Moments",
    "Best Guys Being Dudes Moments",
    "Funny Parkour Fails",
    "Funny Roblox Moments",
    "Funny Swimming Pool Moments",
    "Best Waterslide Moments",
    "Funniest Robot Fails",
    "Funniest Golf Fails",
    "Best Dad Strength Moments",
    "Funniest Dog Moments",
    "Funniest Cat Fails",
    "Satisfying ASMR",
  ],
  sources: ["all"],
  clipCount: 5,
  minClipSeconds: 10,
  maxClipSeconds: 14,
  shuffleOrder: true,
  comedyMode: true,
  copyrightGuard: true,
  countdownReveal: true,
  subscribeCta: true,
  watermark: "@VividlyVibe",
  tiktokViralSound: true,
  tiktokViralSoundDb: -24,
  tiktokViralSoundQuery: "",
  platforms: {
    youtube: true,
    tiktok: true,
  },
  visibility: "public",
  madeForKids: false,
  autoPublishAfterRender: true,
  schedule: {
    enabled: true,
    minPerDay: 6,
    maxPerDay: 10,
    // 08:30-02:00 local (UTC+3) hits UK/EU + US & Canada morning through prime evening!
    windowStart: "08:30",
    windowEnd: "02:00",
    todayDate: null,
    todaySlots: [],
    completedSlots: [],
  },
};

export const DEFAULT_HISTORY = {
  usedVideoIds: [],
  blockedCopyrightIds: [],
  blockedCopyrightLog: [],
  runs: [],
};

export function ensureAutopilotDirs() {
  for (const dir of [AUTOPILOT_DIR, CHROME_PROFILE_DIR, CLIPS_DIR, EXPORTS_DIR, BRAND_DIR]) {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  }
}

export function loadConfig() {
  ensureAutopilotDirs();
  if (!existsSync(CONFIG_PATH)) return structuredClone(DEFAULT_CONFIG);
  try {
    const raw = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
    return {
      ...DEFAULT_CONFIG,
      ...raw,
      platforms: { ...DEFAULT_CONFIG.platforms, ...(raw.platforms || {}) },
      schedule: { ...DEFAULT_CONFIG.schedule, ...(raw.schedule || {}) },
      topics: Array.isArray(raw.topics) && raw.topics.length ? raw.topics : DEFAULT_CONFIG.topics,
      sources: Array.isArray(raw.sources) && raw.sources.length ? raw.sources : DEFAULT_CONFIG.sources,
    };
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export function saveConfig(partial) {
  ensureAutopilotDirs();
  const current = loadConfig();
  const next = {
    ...current,
    ...partial,
    platforms: { ...current.platforms, ...(partial.platforms || {}) },
    schedule: { ...current.schedule, ...(partial.schedule || {}) },
  };
  next.schedule.minPerDay = Math.max(1, Math.min(16, Number(next.schedule.minPerDay) || 6));
  next.schedule.maxPerDay = Math.max(next.schedule.minPerDay, Math.min(16, Number(next.schedule.maxPerDay) || 10));
  writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), "utf8");
  return next;
}

export function loadHistory() {
  ensureAutopilotDirs();
  if (!existsSync(HISTORY_PATH)) return structuredClone(DEFAULT_HISTORY);
  try {
    const raw = JSON.parse(readFileSync(HISTORY_PATH, "utf8"));
    return {
      usedVideoIds: Array.isArray(raw.usedVideoIds) ? raw.usedVideoIds : [],
      blockedCopyrightIds: Array.isArray(raw.blockedCopyrightIds) ? raw.blockedCopyrightIds : [],
      blockedCopyrightLog: Array.isArray(raw.blockedCopyrightLog) ? raw.blockedCopyrightLog : [],
      runs: Array.isArray(raw.runs) ? raw.runs : [],
    };
  } catch {
    return structuredClone(DEFAULT_HISTORY);
  }
}

export function saveHistory(history) {
  ensureAutopilotDirs();
  const trimmed = {
    usedVideoIds: history.usedVideoIds.slice(-3000),
    blockedCopyrightIds: history.blockedCopyrightIds.slice(-3000),
    blockedCopyrightLog: history.blockedCopyrightLog.slice(0, 80),
    runs: history.runs.slice(0, 80),
  };
  writeFileSync(HISTORY_PATH, JSON.stringify(trimmed, null, 2), "utf8");
  return trimmed;
}

export function recordUsedIds(ids) {
  const h = loadHistory();
  const set = new Set(h.usedVideoIds);
  for (const id of ids) {
    if (id) set.add(String(id));
  }
  h.usedVideoIds = Array.from(set);
  return saveHistory(h);
}

export function recordBlockedCopyright(entries) {
  if (!entries?.length) return loadHistory();
  const h = loadHistory();
  const set = new Set(h.blockedCopyrightIds);
  for (const e of entries) {
    if (!e?.id) continue;
    set.add(String(e.id));
    h.blockedCopyrightLog.unshift({
      id: String(e.id),
      title: String(e.title || "").slice(0, 80),
      uploader: String(e.uploader || "").slice(0, 50),
      reason: String(e.reason || "Copyright risk"),
      blockedAt: new Date().toISOString(),
    });
  }
  h.blockedCopyrightIds = Array.from(set);
  return saveHistory(h);
}

export function upsertRunRecord(run) {
  const h = loadHistory();
  const idx = h.runs.findIndex((r) => r.id === run.id);
  if (idx >= 0) h.runs[idx] = { ...h.runs[idx], ...run };
  else h.runs.unshift(run);
  return saveHistory(h);
}

export function slugify(text, fallback = "ranking-short") {
  return (
    String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || fallback
  );
}
