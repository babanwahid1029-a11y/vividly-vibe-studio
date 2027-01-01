import { createReadStream, createWriteStream, existsSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import {
  BRAND_DIR,
  CLIPS_DIR,
  EXPORTS_DIR,
  ensureAutopilotDirs,
  loadConfig,
  loadHistory,
  recordUsedIds,
  saveConfig,
  slugify,
  upsertRunRecord,
} from "./autopilotStore.mjs";
import { discoverAndPrepareClips, makeSocialMetadata } from "./discovery.mjs";
import {
  FACELESS_SCRIPT_BANK,
  NEURAL_VOICE_MAP,
  normalizeUploadedVoice,
  renderFacelessEpisodeOnServer,
  synthesizeNeuralVoice,
} from "./facelessEngine.mjs";
import {
  FACELESS_VOICES_DIR,
  clearFacelessCustomQueue,
  enqueueFacelessCustomParts,
  ensureFacelessDirs,
  loadFacelessConfig,
  loadFacelessHistory,
  saveFacelessActiveArc,
  saveFacelessConfig,
  shiftFacelessCustomPart,
  upsertFacelessRun,
} from "./facelessStore.mjs";
import { renderRankingVideoOnServer } from "./serverRenderer.mjs";
import {
  applyChannelBranding,
  checkStudioSessions,
  openStudioLogin,
  publishToStudios,
} from "./studioPublisher.mjs";

const jobs = new Map();
let runningJobId = null;
let schedulerInterval = null;

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

function readJsonBody(req, maxBytes = 256_000) {
  return new Promise((resolvePromise, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) {
        reject(new Error("Request payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolvePromise(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function createJob(kind, meta = {}) {
  const id = `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const job = {
    id,
    kind,
    status: "running",
    stage: "Starting…",
    progress: 0,
    logs: [],
    createdAt: new Date().toISOString(),
    finishedAt: null,
    result: null,
    error: null,
    ...meta,
  };
  jobs.set(id, job);
  if (jobs.size > 30) {
    const oldest = jobs.keys().next().value;
    if (oldest) jobs.delete(oldest);
  }
  return job;
}

function pushLog(job, message) {
  job.stage = message;
  job.logs.push({ time: new Date().toISOString(), message });
  if (job.logs.length > 80) job.logs = job.logs.slice(-80);
}

function shuffledCopy(items) {
  if (items.length < 2) return items.slice();
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseMinutes(hhmm, fallback) {
  const [h, m] = String(hhmm || "").split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallback;
  return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
}

function formatMinutes(total) {
  const wrapped = ((Math.round(total) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Builds evenly spaced daily publish slots (supports 1 to 16 videos/day).
 * Supports overnight windows (e.g. 09:00 -> 02:30 local UTC+3 = USA, UK & Canada prime time!).
 */
function generateDailySlots(minPerDay, maxPerDay, windowStart = "09:00", windowEnd = "02:30") {
  const lo = Math.max(1, Math.min(16, Number(minPerDay) || 6));
  const hi = Math.max(lo, Math.min(16, Number(maxPerDay) || 10));
  const count = lo + Math.floor(Math.random() * (hi - lo + 1));
  const startMin = parseMinutes(windowStart, 9 * 60);
  let endMin = parseMinutes(windowEnd, 2 * 60 + 30);
  if (endMin <= startMin) endMin += 1440; // overnight window wrapping past midnight
  const span = Math.max(120, endMin - startMin);
  const slots = [];
  for (let i = 0; i < count; i++) {
    const base = count === 1 ? startMin + span / 2 : startMin + (span * i) / (count - 1);
    const jitter = count > 1 ? Math.floor((Math.random() - 0.5) * 14) : 0;
    slots.push(formatMinutes(base + jitter));
  }
  return Array.from(new Set(slots));
}

function ensureTodayScheduleSlots(cfg) {
  const today = todayKey();
  if (cfg.schedule.todayDate === today && Array.isArray(cfg.schedule.todaySlots) && cfg.schedule.todaySlots.length) {
    return cfg;
  }
  const todaySlots = generateDailySlots(
    cfg.schedule.minPerDay,
    cfg.schedule.maxPerDay,
    cfg.schedule.windowStart,
    cfg.schedule.windowEnd,
  );
  return saveConfig({
    schedule: {
      ...cfg.schedule,
      todayDate: today,
      todaySlots,
      completedSlots: [],
    },
  });
}

async function executeDiscoverJob(job, payload) {
  const config = loadConfig();
  const history = loadHistory();
  try {
    const data = await discoverAndPrepareClips({
      topic: payload.topic ?? "",
      sources: payload.sources ?? config.sources,
      count: payload.clipCount ?? config.clipCount ?? 5,
      minClipSeconds: payload.minClipSeconds ?? config.minClipSeconds ?? 10,
      maxClipSeconds: payload.maxClipSeconds ?? config.maxClipSeconds ?? 14,
      customUrls: payload.customUrls ?? [],
      avoidIds: history.usedVideoIds,
      blockedCopyrightIds: history.blockedCopyrightIds,
      copyrightGuard: payload.copyrightGuard ?? config.copyrightGuard ?? true,
      watermark: payload.watermark ?? config.watermark,
      customHashtags: payload.customHashtags ?? "",
      onProgress: ({ stage, progress }) => {
        job.progress = progress;
        pushLog(job, stage);
      },
    });

    const ordered = (payload.shuffleOrder ?? config.shuffleOrder) ? shuffledCopy(data.clips) : data.clips;
    const social = makeSocialMetadata(
      data.title,
      data.topic,
      ordered.map((c) => c.text),
      payload.watermark ?? config.watermark,
      payload.customHashtags ?? "",
    );
    recordUsedIds(ordered.map((c) => c.id));

    job.status = "done";
    job.progress = 1;
    job.finishedAt = new Date().toISOString();
    job.result = {
      batchId: data.batchId,
      topic: data.topic,
      title: data.title,
      social,
      copyrightSkipped: data.copyrightSkipped,
      clips: ordered.map((c, idx) => ({
        id: c.id,
        source: c.source,
        sourceUrl: c.sourceUrl,
        text: c.text,
        subtitle: c.subtitle || "",
        fileName: c.fileName,
        duration: c.duration,
        width: c.width,
        height: c.height,
        downloadUrl: `/api/autopilot/clip/${encodeURIComponent(data.batchId)}/${idx}`,
        _filePath: c.filePath,
      })),
    };
  } catch (err) {
    job.status = "error";
    job.error = err instanceof Error ? err.message : String(err);
    job.finishedAt = new Date().toISOString();
    pushLog(job, `Error: ${job.error}`);
  }
}

async function executeFullAutopilotJob(job, payload = {}) {
  const config = loadConfig();
  const history = loadHistory();
  const platforms = {
    youtube: payload.platforms?.youtube ?? config.platforms.youtube,
    tiktok: payload.platforms?.tiktok ?? config.platforms.tiktok,
  };
  const visibility = payload.visibility ?? config.visibility ?? "public";
  const madeForKids = payload.madeForKids ?? config.madeForKids ?? false;
  const shouldPublish = payload.publish ?? config.autoPublishAfterRender ?? true;
  const watermark = payload.watermark ?? config.watermark ?? "@VividlyVibe";
  const comedyMode = payload.comedyMode ?? config.comedyMode ?? true;
  const copyrightGuard = payload.copyrightGuard ?? config.copyrightGuard ?? true;

  const runRecord = {
    id: job.id,
    createdAt: job.createdAt,
    topic: "Autonomous Viral Pick",
    title: "",
    clipCount: 0,
    status: "running",
    exportFileName: null,
    exportUrl: null,
    publishResults: null,
    error: null,
  };
  upsertRunRecord(runRecord);

  try {
    // 1. Fully autonomous single-theme viral discovery + Copyright Guard + >=10s full-story clips
    const discovered = await discoverAndPrepareClips({
      topic: payload.topic ?? "",
      sources: payload.sources ?? config.sources,
      count: payload.clipCount ?? config.clipCount ?? 5,
      minClipSeconds: payload.minClipSeconds ?? config.minClipSeconds ?? 10,
      maxClipSeconds: payload.maxClipSeconds ?? config.maxClipSeconds ?? 14,
      customUrls: payload.customUrls ?? [],
      avoidIds: history.usedVideoIds,
      blockedCopyrightIds: history.blockedCopyrightIds,
      copyrightGuard,
      watermark,
      customHashtags: payload.customHashtags ?? config.customHashtags ?? "",
      onProgress: ({ stage, progress }) => {
        job.progress = progress * 0.45;
        pushLog(job, stage);
      },
    });

    // Preserve the climax-ordered clip sequence (2nd strongest hook opener -> #1 most-viewed finale)
    // when countdownReveal is enabled, instead of randomising away the viral climax!
    const useClimaxOrder = payload.countdownReveal ?? config.countdownReveal ?? true;
    const ordered = !useClimaxOrder && (payload.shuffleOrder ?? config.shuffleOrder)
      ? shuffledCopy(discovered.clips)
      : discovered.clips;
    const social = makeSocialMetadata(
      discovered.title,
      discovered.topic,
      ordered.map((c) => c.text),
      watermark,
      payload.customHashtags ?? config.customHashtags ?? "",
      config.youtubeChannelHandle ?? "@VividlyVibe-16",
    );
    recordUsedIds(ordered.map((c) => c.id));

    runRecord.topic = discovered.topic;
    runRecord.title = discovered.title;
    runRecord.clipCount = ordered.length;
    upsertRunRecord(runRecord);

    // 2. Render 1080x1920 ranking MP4 with funny burned-in subtitles, 5->1 retention countdown & Subscribe/Follow CTAs
    const isAsmrTheme = discovered.themeKind === "asmr";
    const rendered = await renderRankingVideoOnServer({
      title: discovered.title,
      clips: ordered,
      watermark,
      comedyMode: isAsmrTheme ? false : comedyMode,
      countdownReveal: payload.countdownReveal ?? config.countdownReveal ?? true,
      subscribeCta: payload.subscribeCta ?? config.subscribeCta ?? true,
      splitPlatformCuts: Boolean(platforms.youtube && platforms.tiktok),
      onProgress: ({ stage, progress }) => {
        job.progress = 0.45 + progress * 0.35;
        pushLog(job, stage);
      },
    });

    runRecord.exportFileName = rendered.fileName;
    runRecord.exportUrl = `/api/autopilot/export/${encodeURIComponent(rendered.fileName)}`;
    upsertRunRecord(runRecord);

    // 3. Auto-publish to YouTube Shorts + Normal TikTok Video
    let publishResults = null;
    if (shouldPublish && (platforms.youtube || platforms.tiktok)) {
      job.progress = 0.82;
      pushLog(job, "Publishing to YouTube Shorts & TikTok Normal Video…");
      publishResults = await publishToStudios({
        videoPath: rendered.filePath,
        tiktokVideoPath: rendered.tiktokFilePath,
        youtubeTitle: social.youtubeTitle,
        tiktokCaption: social.tiktokCaption,
        description: social.description,
        visibility,
        madeForKids,
        platforms,
        tiktokViralSound: payload.tiktokViralSound ?? config.tiktokViralSound ?? true,
        tiktokViralSoundDb: payload.tiktokViralSoundDb ?? config.tiktokViralSoundDb ?? -24,
        tiktokViralSoundQuery: payload.tiktokViralSoundQuery ?? config.tiktokViralSoundQuery ?? "",
        onLog: (msg) => pushLog(job, msg),
      });
    }

    job.status = "done";
    job.progress = 1;
    job.finishedAt = new Date().toISOString();
    job.result = {
      topic: discovered.topic,
      title: discovered.title,
      social,
      copyrightSkipped: discovered.copyrightSkipped,
      exportFileName: rendered.fileName,
      exportUrl: runRecord.exportUrl,
      exportSize: rendered.size,
      clipCount: ordered.length,
      qa: rendered.qa || null,
      publishResults,
    };

    runRecord.status = "done";
    runRecord.publishResults = publishResults;
    upsertRunRecord(runRecord);
  } catch (err) {
    job.status = "error";
    job.error = err instanceof Error ? err.message : String(err);
    job.finishedAt = new Date().toISOString();
    pushLog(job, `Autopilot failed: ${job.error}`);

    runRecord.status = "error";
    runRecord.error = job.error;
    upsertRunRecord(runRecord);
  } finally {
    if (runningJobId === job.id) runningJobId = null;
  }
}

async function executePublishJob(job, payload) {
  try {
    const safeName = basename(String(payload.fileName || ""));
    const videoPath = join(EXPORTS_DIR, safeName);
    if (!safeName || !existsSync(videoPath)) {
      throw new Error("Video file not found. Please export the video first.");
    }
    pushLog(job, "Starting Studio publisher (YouTube Shorts + Normal TikTok Video)…");
    job.progress = 0.15;

    const results = await publishToStudios({
      videoPath,
      youtubeTitle: String(payload.youtubeTitle || payload.title || "Ranking Short #Shorts"),
      tiktokCaption: String(payload.tiktokCaption || payload.title || "Ranking Video #viral #fyp"),
      description: String(payload.description || ""),
      visibility: payload.visibility || "public",
      madeForKids: Boolean(payload.madeForKids),
      platforms: payload.platforms || { youtube: true, tiktok: true },
      tiktokViralSound: payload.tiktokViralSound ?? true,
      tiktokViralSoundDb: payload.tiktokViralSoundDb ?? -24,
      tiktokViralSoundQuery: payload.tiktokViralSoundQuery ?? "",
      onLog: (msg) => {
        job.progress = Math.min(0.95, job.progress + 0.08);
        pushLog(job, msg);
      },
    });

    job.status = "done";
    job.progress = 1;
    job.finishedAt = new Date().toISOString();
    job.result = { fileName: safeName, publishResults: results };

    upsertRunRecord({
      id: job.id,
      createdAt: job.createdAt,
      topic: "Manual Studio Publish",
      title: String(payload.youtubeTitle || payload.title || safeName),
      clipCount: Number(payload.clipCount || 0),
      status: "done",
      exportFileName: safeName,
      exportUrl: `/api/autopilot/export/${encodeURIComponent(safeName)}`,
      publishResults: results,
      error: null,
    });
  } catch (err) {
    job.status = "error";
    job.error = err instanceof Error ? err.message : String(err);
    job.finishedAt = new Date().toISOString();
    pushLog(job, `Publish error: ${job.error}`);
  } finally {
    if (runningJobId === job.id) runningJobId = null;
  }
}

async function executeBrandApplyJob(job, payload) {
  try {
    const logoPath = join(BRAND_DIR, "vividly-vibe-logo.png");
    const bannerPath = join(BRAND_DIR, "vividly-vibe-banner.png");
    pushLog(job, "Opening Chrome to apply Vividly Vibe Logo & Cover…");
    job.progress = 0.2;

    const results = await applyChannelBranding({
      logoPath,
      bannerPath,
      platforms: payload.platforms || { youtube: true, tiktok: true },
      onLog: (msg) => {
        job.progress = Math.min(0.95, job.progress + 0.1);
        pushLog(job, msg);
      },
    });

    job.status = "done";
    job.progress = 1;
    job.finishedAt = new Date().toISOString();
    job.result = { publishResults: results };
  } catch (err) {
    job.status = "error";
    job.error = err instanceof Error ? err.message : String(err);
    job.finishedAt = new Date().toISOString();
    pushLog(job, `Branding error: ${job.error}`);
  } finally {
    if (runningJobId === job.id) runningJobId = null;
  }
}

function ensureTodayFacelessSlots(cfg) {
  const today = todayKey();
  if (cfg.schedule.todayDate === today && Array.isArray(cfg.schedule.todaySlots) && cfg.schedule.todaySlots.length) {
    return cfg;
  }
  const todaySlots = generateDailySlots(
    cfg.schedule.minPerDay,
    cfg.schedule.maxPerDay,
    cfg.schedule.windowStart,
    cfg.schedule.windowEnd,
  );
  return saveFacelessConfig({
    schedule: {
      ...cfg.schedule,
      todayDate: today,
      todaySlots,
      completedSlots: [],
    },
  });
}

async function executeFacelessAutopilotJob(job, payload = {}) {
  const cfg = loadFacelessConfig();
  const hist = loadFacelessHistory();
  const platforms = {
    youtube: payload.platforms?.youtube ?? cfg.platforms.youtube,
    tiktok: payload.platforms?.tiktok ?? cfg.platforms.tiktok,
  };
  const shouldPublish = payload.publish ?? cfg.autoPublishAfterRender ?? false;

  // Auto-split stories into sequential Part 1 -> Part 2 -> ... -> Part N (Finale) cliffhanger arcs!
  const useMultiPart = payload.multiPartSeries ?? cfg.multiPartSeries ?? true;
  const totalParts = useMultiPart
    ? Math.max(2, Math.min(15, Number(payload.totalParts ?? payload.partsPerStory ?? cfg.partsPerStory) || 3))
    : 1;

  let picked = null;
  let partNumber = Number(payload.partNumber || 1);
  if (payload.storyTitle) {
    picked = FACELESS_SCRIPT_BANK.find((s) => s.title.toLowerCase() === String(payload.storyTitle).toLowerCase()) || null;
  }
  if (!picked && useMultiPart && !payload.title && !payload.niche && hist.activeArc && hist.activeArc.nextPart <= hist.activeArc.totalParts) {
    picked = FACELESS_SCRIPT_BANK.find((s) => s.title === hist.activeArc.baseTitle) || null;
    if (picked) {
      partNumber = hist.activeArc.nextPart;
    }
  }
  if (!picked) {
    const activeNiches = payload.niche
      ? [payload.niche]
      : (payload.niches?.length ? payload.niches : cfg.niches) || [];
    const pool = activeNiches.length
      ? FACELESS_SCRIPT_BANK.filter((s) => activeNiches.some((n) => n.toLowerCase() === s.niche.toLowerCase()))
      : FACELESS_SCRIPT_BANK;
    const effectivePool = pool.length ? pool : FACELESS_SCRIPT_BANK;
    const unused = effectivePool.filter((s) => !hist.usedTitles.some((u) => u.startsWith(s.title)));
    picked = (unused.length ? unused : effectivePool)[Math.floor(Math.random() * (unused.length ? unused.length : effectivePool.length))];
    partNumber = Number(payload.partNumber || 1);
  }

  const niche = picked.niche || payload.niche;
  const baseTitle = payload.title || picked.title;
  const partSuffix = useMultiPart ? (partNumber === totalParts ? ` (Part ${partNumber} Finale)` : ` (Part ${partNumber})`) : "";
  const title = baseTitle.includes("(Part ") ? baseTitle : `${baseTitle}${partSuffix}`;

  let scenes;
  const bankVisuals = Array.isArray(picked.sceneVisuals) ? picked.sceneVisuals : [];
  let sceneVisuals = [];
  if (Array.isArray(payload.scenes) && payload.scenes.length) {
    scenes = payload.scenes;
    sceneVisuals = Array.isArray(payload.sceneVisuals) ? payload.sceneVisuals : bankVisuals;
  } else if (useMultiPart && picked.partScripts?.[partNumber]) {
    scenes = picked.partScripts[partNumber].scenes;
    sceneVisuals = picked.partScripts[partNumber].visuals || bankVisuals;
  } else if (!useMultiPart) {
    scenes = picked.scenes;
    sceneVisuals = bankVisuals;
  } else if (partNumber === 1) {
    scenes = [
      picked.scenes[0],
      picked.scenes[1],
      "Nobody realized the real twist was already unfolding in the shadows.",
      "Follow right now for Part 2 — what happened next shocked everyone.",
    ];
    sceneVisuals = bankVisuals.length >= 4 ? [bankVisuals[0], bankVisuals[1], bankVisuals[2], bankVisuals[3]] : bankVisuals;
  } else if (partNumber === 2) {
    scenes = [
      "Part two — picking up right where we left off.",
      picked.scenes[2],
      "Every single witness froze as the impossible happened right before their eyes.",
      "Tap follow for the Part 3 Finale — you will never guess how it ends.",
    ];
    sceneVisuals = bankVisuals.length >= 4 ? [bankVisuals[1], bankVisuals[2], bankVisuals[3], bankVisuals[0]] : bankVisuals;
  } else {
    scenes = [
      "Part three finale — here is how the story finally ended.",
      picked.scenes[3],
      "To this day, people still argue about what really happened in those final seconds.",
      "Rate this story from one to ten below and follow for tomorrow's new three-part series.",
    ];
    sceneVisuals = bankVisuals.length >= 4 ? [bankVisuals[2], bankVisuals[3], bankVisuals[0], bankVisuals[1]] : bankVisuals;
  }

  if (useMultiPart && shouldPublish && !payload.title) {
    saveFacelessActiveArc(
      partNumber < totalParts
        ? { baseTitle: picked.title, niche, nextPart: partNumber + 1, totalParts }
        : null,
    );
  }
  const artStyle = payload.artStyle && payload.artStyle !== "auto"
    ? payload.artStyle
    : cfg.artStyle !== "auto"
      ? cfg.artStyle
      : picked.artStyle;
  const captionStyle = payload.captionStyle && payload.captionStyle !== "auto"
    ? payload.captionStyle
    : cfg.captionStyle && cfg.captionStyle !== "auto"
      ? cfg.captionStyle
      : picked.captionStyle;
  const colorGrade = payload.colorGrade && payload.colorGrade !== "auto"
    ? payload.colorGrade
    : cfg.colorGrade !== "auto"
      ? cfg.colorGrade
      : picked.colorGrade;
  const voicePersona = payload.voicePersona && payload.voicePersona !== "auto"
    ? payload.voicePersona
    : cfg.voicePersona && cfg.voicePersona !== "auto"
      ? cfg.voicePersona
      : picked.voicePersona;
  const musicTrack = payload.musicTrack && payload.musicTrack !== "auto"
    ? payload.musicTrack
    : cfg.musicTrack !== "auto"
      ? cfg.musicTrack
      : picked.musicTrack;
  const customVoicePaths = Array.isArray(payload.customVoiceFiles)
    ? payload.customVoiceFiles.map((f) => (f ? join(FACELESS_VOICES_DIR, basename(String(f))) : ""))
    : [];

  const runRecord = {
    id: job.id,
    createdAt: job.createdAt,
    niche,
    title,
    artStyle,
    captionStyle,
    colorGrade,
    voicePersona,
    musicTrack,
    status: "running",
    exportFileName: null,
    exportUrl: null,
    qa: null,
    publishResults: null,
    error: null,
  };
  upsertFacelessRun(runRecord);

  try {
    const rendered = await renderFacelessEpisodeOnServer({
      title,
      niche,
      partNumber: useMultiPart ? partNumber : 0,
      totalParts: useMultiPart ? totalParts : 0,
      artStyle,
      captionStyle,
      colorGrade,
      voicePersona,
      musicTrack,
      musicVolume: payload.musicVolume ?? cfg.musicVolume ?? 0.28,
      sfxEnabled: payload.sfxEnabled ?? cfg.sfxEnabled ?? true,
      scenes,
      sceneVisuals,
      customVoicePaths,
      watermark: payload.watermark ?? cfg.watermark ?? "@VividlyVibe",
      customHashtags: payload.customHashtags ?? cfg.customHashtags ?? "#kurd #slemany #kurdistan #erbil #hawler #suli #suly",
      youtubeHandle: cfg.youtubeChannelHandle ?? "@VividlyVibe-16",
      onProgress: ({ stage, progress }) => {
        job.progress = shouldPublish ? progress * 0.78 : progress;
        pushLog(job, stage);
      },
    });

    runRecord.exportFileName = rendered.fileName;
    runRecord.exportUrl = `/api/autopilot/export/${encodeURIComponent(rendered.fileName)}`;
    runRecord.qa = rendered.qa;
    upsertFacelessRun(runRecord);

    let publishResults = null;
    if (shouldPublish && (platforms.youtube || platforms.tiktok)) {
      job.progress = 0.82;
      pushLog(job, "Publishing QA-verified Faceless episode to YouTube Shorts & TikTok…");
      publishResults = await publishToStudios({
        videoPath: rendered.filePath,
        youtubeTitle: rendered.social.youtubeTitle,
        tiktokCaption: rendered.social.tiktokCaption,
        description: rendered.social.description,
        visibility: payload.visibility ?? cfg.visibility ?? "public",
        madeForKids: payload.madeForKids ?? cfg.madeForKids ?? false,
        platforms,
        tiktokViralSound: payload.tiktokViralSound ?? cfg.tiktokViralSound ?? true,
        tiktokViralSoundDb: payload.tiktokViralSoundDb ?? cfg.tiktokViralSoundDb ?? -24,
        tiktokViralSoundQuery: payload.tiktokViralSoundQuery ?? cfg.tiktokViralSoundQuery ?? "",
        onLog: (msg) => pushLog(job, msg),
      });
    }

    job.status = "done";
    job.progress = 1;
    job.finishedAt = new Date().toISOString();
    job.result = {
      niche,
      title,
      artStyle,
      captionStyle,
      colorGrade,
      voicePersona,
      musicTrack,
      voiceEngineUsed: rendered.voiceEngineUsed,
      duration: rendered.duration,
      sceneDurations: rendered.sceneDurations,
      social: rendered.social,
      exportFileName: rendered.fileName,
      exportUrl: runRecord.exportUrl,
      exportSize: rendered.size,
      qa: rendered.qa,
      publishResults,
    };

    runRecord.status = "done";
    runRecord.publishResults = publishResults;
    upsertFacelessRun(runRecord);
  } catch (err) {
    job.status = "error";
    job.error = err instanceof Error ? err.message : String(err);
    job.finishedAt = new Date().toISOString();
    pushLog(job, `Faceless Autopilot failed: ${job.error}`);

    runRecord.status = "error";
    runRecord.error = job.error;
    upsertFacelessRun(runRecord);
  } finally {
    if (runningJobId === job.id) runningJobId = null;
  }
}

/**
 * Autonomous 3-6 Videos/Day Scheduler:
 * Fires automatically across spaced slots without requiring any user prompts.
 */
function startAutonomousScheduler() {
  if (schedulerInterval) return;
  schedulerInterval = setInterval(() => {
    try {
      if (runningJobId) return;
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();

      // 1. Check Ranking Shorts Autopilot
      let cfg = loadConfig();
      if (cfg.schedule?.enabled) {
        cfg = ensureTodayScheduleSlots(cfg);
        const completed = new Set(cfg.schedule.completedSlots || []);
        const dueSlot = (cfg.schedule.todaySlots || []).find((slot) => {
          if (completed.has(slot)) return false;
          const slotMin = parseMinutes(slot, -1);
          const diff = (nowMin - slotMin + 1440) % 1440;
          return slotMin >= 0 && diff <= 45;
        });

        if (dueSlot) {
          completed.add(dueSlot);
          saveConfig({
            schedule: {
              ...cfg.schedule,
              completedSlots: Array.from(completed),
            },
          });
          const job = createJob("autopilot", { trigger: `schedule:${dueSlot}` });
          runningJobId = job.id;
          void executeFullAutopilotJob(job, {});
          return;
        }
      }

      // 2. Check FacelessStudio Autopilot (prioritizes user's pasted Custom Story Queue Part 1->2->3... first!)
      let fcfg = loadFacelessConfig();
      if (fcfg.schedule?.enabled) {
        fcfg = ensureTodayFacelessSlots(fcfg);
        const fCompleted = new Set(fcfg.schedule.completedSlots || []);
        const fDueSlot = (fcfg.schedule.todaySlots || []).find((slot) => {
          if (fCompleted.has(slot)) return false;
          const slotMin = parseMinutes(slot, -1);
          const diff = (nowMin - slotMin + 1440) % 1440;
          return slotMin >= 0 && diff <= 45;
        });

        if (fDueSlot) {
          fCompleted.add(fDueSlot);
          saveFacelessConfig({
            schedule: {
              ...fcfg.schedule,
              completedSlots: Array.from(fCompleted),
            },
          });
          const queuedCustom = shiftFacelessCustomPart();
          const job = createJob("faceless", {
            trigger: queuedCustom ? `custom-story-schedule:${fDueSlot}` : `faceless-schedule:${fDueSlot}`,
          });
          runningJobId = job.id;
          void executeFacelessAutopilotJob(job, queuedCustom ? { ...queuedCustom, publish: true } : { publish: true });
        }
      }
    } catch {
      /* ignore scheduler tick errors */
    }
  }, 30_000);
  if (typeof schedulerInterval.unref === "function") schedulerInterval.unref();
}

function publicJob(job) {
  if (!job) return null;
  const copy = { ...job };
  if (copy.result?.clips) {
    copy.result = {
      ...copy.result,
      clips: copy.result.clips.map(({ _filePath, ...rest }) => rest),
    };
  }
  return copy;
}

function streamFile(res, filePath, contentType = "video/mp4") {
  if (!existsSync(filePath)) {
    return sendJson(res, 404, { error: "File not found." });
  }
  const size = statSync(filePath).size;
  res.statusCode = 200;
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", String(size));
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  createReadStream(filePath).pipe(res);
}

function attachMiddleware(middlewares) {
  ensureAutopilotDirs();
  startAutonomousScheduler();

  middlewares.use("/api/autopilot/state", (req, res) => {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    let config = loadConfig();
    if (config.schedule?.enabled) config = ensureTodayScheduleSlots(config);
    const activeJob = runningJobId ? publicJob(jobs.get(runningJobId)) : null;
    const hasLogo = existsSync(join(BRAND_DIR, "vividly-vibe-logo.png"));
    const hasBanner = existsSync(join(BRAND_DIR, "vividly-vibe-banner.png"));
    return sendJson(res, 200, {
      config,
      history: loadHistory(),
      activeJob,
      brand: {
        logoUrl: hasLogo ? "/brand/vividly-vibe-logo.png" : null,
        bannerUrl: hasBanner ? "/brand/vividly-vibe-banner.png" : null,
      },
    });
  });

  middlewares.use("/api/autopilot/config", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    try {
      const body = await readJsonBody(req);
      let next = saveConfig(body);
      if (body.regenerateSlots || (next.schedule.enabled && !next.schedule.todaySlots?.length)) {
        const slots = generateDailySlots(
          next.schedule.minPerDay,
          next.schedule.maxPerDay,
          next.schedule.windowStart,
          next.schedule.windowEnd,
        );
        next = saveConfig({
          schedule: {
            ...next.schedule,
            todayDate: todayKey(),
            todaySlots: slots,
            completedSlots: [],
          },
        });
      }
      return sendJson(res, 200, { config: next });
    } catch (err) {
      return sendJson(res, 400, { error: err instanceof Error ? err.message : "Invalid config" });
    }
  });

  middlewares.use("/api/autopilot/discover", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    try {
      const body = await readJsonBody(req);
      const job = createJob("discover");
      void executeDiscoverJob(job, body);
      return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
    } catch (err) {
      return sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" });
    }
  });

  middlewares.use("/api/autopilot/run", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    if (runningJobId) {
      return sendJson(res, 409, {
        error: "An Autopilot or Publish job is already running. Wait for it to finish first.",
        jobId: runningJobId,
      });
    }
    try {
      const body = await readJsonBody(req);
      const job = createJob("autopilot", { trigger: "manual" });
      runningJobId = job.id;
      void executeFullAutopilotJob(job, body);
      return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
    } catch (err) {
      return sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" });
    }
  });

  middlewares.use("/api/autopilot/job/", (req, res) => {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    const id = decodeURIComponent((req.url || "").split("?")[0].replace(/^\/+/, ""));
    const job = jobs.get(id);
    if (!job) return sendJson(res, 404, { error: "Job not found" });
    return sendJson(res, 200, { job: publicJob(job) });
  });

  middlewares.use("/api/autopilot/clip/", (req, res) => {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    const parts = (req.url || "").split("?")[0].replace(/^\/+/, "").split("/");
    const batchId = decodeURIComponent(parts[0] || "");
    const idx = Number(parts[1]);
    if (!batchId || !Number.isInteger(idx) || idx < 0) {
      return sendJson(res, 400, { error: "Invalid clip path" });
    }
    let targetPath = "";
    for (const j of jobs.values()) {
      if (j.result?.batchId === batchId && j.result.clips?.[idx]?._filePath) {
        targetPath = j.result.clips[idx]._filePath;
        break;
      }
    }
    if (!targetPath) {
      const safeBatch = basename(batchId);
      const candidate = resolve(CLIPS_DIR, safeBatch, `c-${idx}`, "clip.mp4");
      if (candidate.startsWith(resolve(CLIPS_DIR))) targetPath = candidate;
    }
    return streamFile(res, targetPath, "video/mp4");
  });

  middlewares.use("/api/autopilot/export/", (req, res) => {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    const safeName = basename(decodeURIComponent((req.url || "").split("?")[0].replace(/^\/+/, "")));
    const targetPath = join(EXPORTS_DIR, safeName);
    return streamFile(res, targetPath, "video/mp4");
  });

  middlewares.use("/api/exports/save", (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    ensureAutopilotDirs();
    const rawHeader = String(req.headers["x-video-filename"] || "ranking-short.mp4");
    const decoded = decodeURIComponent(rawHeader);
    const base = slugify(decoded.replace(/\.mp4$/i, ""), "ranking-short");
    const fileName = `${base}-${Date.now().toString(36)}.mp4`;
    const targetPath = join(EXPORTS_DIR, fileName);

    const out = createWriteStream(targetPath);
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
    });
    req.pipe(out);
    out.on("finish", () => {
      sendJson(res, 200, {
        fileName,
        size,
        url: `/api/autopilot/export/${encodeURIComponent(fileName)}`,
      });
    });
    out.on("error", (err) => {
      sendJson(res, 500, { error: err.message });
    });
  });

  middlewares.use("/api/publish/status", async (req, res) => {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    try {
      const status = await checkStudioSessions();
      return sendJson(res, 200, status);
    } catch (err) {
      return sendJson(res, 500, { error: err instanceof Error ? err.message : "Failed checking sessions" });
    }
  });

  middlewares.use("/api/publish/connect", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    try {
      const body = await readJsonBody(req);
      const platform = body.platform === "tiktok" ? "tiktok" : "youtube";
      const result = await openStudioLogin(platform);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 409, { error: err instanceof Error ? err.message : "Could not open Chrome" });
    }
  });

  middlewares.use("/api/publish/run", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    if (runningJobId) {
      return sendJson(res, 409, {
        error: "Another publish or autopilot job is currently running.",
        jobId: runningJobId,
      });
    }
    try {
      const body = await readJsonBody(req);
      const job = createJob("publish");
      runningJobId = job.id;
      void executePublishJob(job, body);
      return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
    } catch (err) {
      return sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" });
    }
  });

  middlewares.use("/api/brand/apply", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    if (runningJobId) {
      return sendJson(res, 409, {
        error: "Another Studio browser task is currently running. Wait for it to finish first.",
        jobId: runningJobId,
      });
    }
    try {
      const body = await readJsonBody(req);
      const job = createJob("brand");
      runningJobId = job.id;
      void executeBrandApplyJob(job, body);
      return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
    } catch (err) {
      return sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" });
    }
  });

  // ==================== FacelessStudio TTS, Custom Voice & Autopilot APIs ====================

  middlewares.use("/api/faceless/tts", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    try {
      const body = await readJsonBody(req);
      const text = String(body.text || "").trim();
      const persona = String(body.voicePersona || "deep-cinematic");
      if (!text) return sendJson(res, 400, { error: "Text is required for TTS." });
      const { filePath, contentType, engine, voiceLabel } = await synthesizeNeuralVoice(text, persona);
      res.setHeader("X-TTS-Engine", engine);
      res.setHeader("X-TTS-Voice", voiceLabel);
      res.setHeader("Access-Control-Expose-Headers", "X-TTS-Engine, X-TTS-Voice");
      return streamFile(res, filePath, contentType || "audio/wav");
    } catch (err) {
      return sendJson(res, 500, { error: err instanceof Error ? err.message : "TTS failed" });
    }
  });

  middlewares.use("/api/faceless/my-voice-profile", (req, res) => {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    ensureFacelessDirs();
    const masterPath = join(FACELESS_VOICES_DIR, "my-voice-master.wav");
    if (!existsSync(masterPath)) {
      return sendJson(res, 200, { hasMaster: false, fileName: null, url: null, size: 0 });
    }
    return sendJson(res, 200, {
      hasMaster: true,
      fileName: "my-voice-master.wav",
      url: "/api/faceless/voice/my-voice-master.wav",
      size: statSync(masterPath).size,
    });
  });

  middlewares.use("/api/faceless/voice-upload", (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    ensureFacelessDirs();
    const rawName = decodeURIComponent(String(req.headers["x-voice-filename"] || "my-voice.webm"));
    const isMaster = /my-voice-master/i.test(rawName);
    const ext = rawName.match(/\.(webm|wav|mp3|m4a|ogg)$/i)?.[0] || ".webm";
    const tmpRaw = join(FACELESS_VOICES_DIR, `raw-${Date.now().toString(36)}${ext}`);
    const finalName = isMaster
      ? "my-voice-master.wav"
      : `my-voice-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}.wav`;
    const finalPath = join(FACELESS_VOICES_DIR, finalName);

    const out = createWriteStream(tmpRaw);
    req.pipe(out);
    out.on("finish", async () => {
      try {
        const norm = await normalizeUploadedVoice(tmpRaw, finalPath);
        try {
          if (existsSync(tmpRaw)) {
            const { rmSync } = await import("node:fs");
            rmSync(tmpRaw, { force: true });
          }
        } catch {
          /* ignore */
        }
        if (!norm.ok) return sendJson(res, 500, { error: "Could not decode recorded audio." });
        return sendJson(res, 200, {
          fileName: finalName,
          duration: norm.duration,
          size: statSync(finalPath).size,
          url: `/api/faceless/voice/${encodeURIComponent(finalName)}`,
        });
      } catch (err) {
        return sendJson(res, 500, { error: err instanceof Error ? err.message : "Voice processing failed" });
      }
    });
    out.on("error", (err) => sendJson(res, 500, { error: err.message }));
  });

  middlewares.use("/api/faceless/voice/", (req, res) => {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    const safeName = basename(decodeURIComponent((req.url || "").split("?")[0].replace(/^\/+/, "")));
    const targetPath = join(FACELESS_VOICES_DIR, safeName);
    const contentType = safeName.endsWith(".mp3")
      ? "audio/mpeg"
      : safeName.endsWith(".wav")
        ? "audio/wav"
        : "audio/webm";
    return streamFile(res, targetPath, contentType);
  });

  middlewares.use("/api/faceless/state", (req, res) => {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    let config = loadFacelessConfig();
    if (config.schedule?.enabled) config = ensureTodayFacelessSlots(config);
    const activeJob = runningJobId ? publicJob(jobs.get(runningJobId)) : null;
    return sendJson(res, 200, {
      config,
      history: loadFacelessHistory(),
      activeJob,
      voices: NEURAL_VOICE_MAP,
      scriptsCount: FACELESS_SCRIPT_BANK.length,
    });
  });

  middlewares.use("/api/faceless/config", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    try {
      const body = await readJsonBody(req);
      let next = saveFacelessConfig(body);
      if (body.regenerateSlots || (next.schedule.enabled && !next.schedule.todaySlots?.length)) {
        const slots = generateDailySlots(
          next.schedule.minPerDay,
          next.schedule.maxPerDay,
          next.schedule.windowStart,
          next.schedule.windowEnd,
        );
        next = saveFacelessConfig({
          schedule: {
            ...next.schedule,
            todayDate: todayKey(),
            todaySlots: slots,
            completedSlots: [],
          },
        });
      }
      return sendJson(res, 200, { config: next });
    } catch (err) {
      return sendJson(res, 400, { error: err instanceof Error ? err.message : "Invalid Faceless config" });
    }
  });

  middlewares.use("/api/faceless/custom-queue/clear", (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    clearFacelessCustomQueue();
    return sendJson(res, 200, { ok: true, queue: [] });
  });

  middlewares.use("/api/faceless/custom-queue", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    try {
      const body = await readJsonBody(req, 1_500_000);
      const rawParts = Array.isArray(body.parts) ? body.parts : [];
      if (!rawParts.length) {
        return sendJson(res, 400, { error: "Provide at least 1 story part." });
      }
      const mode = String(body.mode || "schedule"); // "schedule" | "publish_first" | "publish_all" | "preview_first"
      const normalizedParts = rawParts.slice(0, 15).map((p, idx) => ({
        title: String(p.title || `Custom Story (Part ${idx + 1})`).slice(0, 120),
        niche: String(p.niche || body.niche || "Custom Story"),
        partNumber: Number(p.partNumber || idx + 1),
        totalParts: Number(p.totalParts || rawParts.length),
        multiPartSeries: rawParts.length > 1,
        partsPerStory: rawParts.length,
        artStyle: p.artStyle || body.artStyle || "cinematic-4k",
        captionStyle: p.captionStyle || body.captionStyle || "bold-yellow",
        colorGrade: p.colorGrade || body.colorGrade || "cinematic",
        voicePersona: p.voicePersona || body.voicePersona || "deep-cinematic",
        musicTrack: p.musicTrack || body.musicTrack || "olympus-rise",
        musicVolume: body.musicVolume ?? 0.28,
        sfxEnabled: body.sfxEnabled ?? true,
        customHashtags: body.customHashtags || undefined,
        scenes: Array.isArray(p.scenes) ? p.scenes.map((s) => String(s || "").trim()).filter(Boolean) : [],
        sceneVisuals: Array.isArray(p.sceneVisuals)
          ? p.sceneVisuals.map((v) => String(v || "").trim())
          : [],
      }));

      if (mode === "schedule") {
        const queue = enqueueFacelessCustomParts(normalizedParts);
        return sendJson(res, 200, { ok: true, mode, queuedCount: normalizedParts.length, totalQueue: queue.length, queue });
      }

      if (runningJobId) {
        return sendJson(res, 409, {
          error: "Another Autopilot or Publish job is currently running. Wait for it to finish, or choose 'Schedule All Parts'.",
          jobId: runningJobId,
        });
      }

      if (mode === "preview_first") {
        const first = normalizedParts[0];
        const job = createJob("faceless", { trigger: "custom-story-preview" });
        runningJobId = job.id;
        void executeFacelessAutopilotJob(job, { ...first, publish: false });
        return sendJson(res, 202, { ok: true, mode, jobId: job.id, job: publicJob(job) });
      }

      if (mode === "publish_first") {
        const [first, ...rest] = normalizedParts;
        const queue = rest.length ? enqueueFacelessCustomParts(rest) : loadFacelessHistory().customQueue;
        const job = createJob("faceless", { trigger: "custom-story-part-1" });
        runningJobId = job.id;
        void executeFacelessAutopilotJob(job, { ...first, publish: true });
        return sendJson(res, 202, {
          ok: true,
          mode,
          jobId: job.id,
          job: publicJob(job),
          queuedRemaining: rest.length,
          totalQueue: queue.length,
        });
      }

      // mode === "publish_all": sequentially render & publish all parts back-to-back on the local server
      const first = normalizedParts[0];
      const firstJob = createJob("faceless", { trigger: `custom-story-batch:1/${normalizedParts.length}` });
      runningJobId = firstJob.id;
      void (async () => {
        await executeFacelessAutopilotJob(firstJob, { ...first, publish: true });
        for (let i = 1; i < normalizedParts.length; i++) {
          await new Promise((r) => setTimeout(r, 5000));
          const nextJob = createJob("faceless", { trigger: `custom-story-batch:${i + 1}/${normalizedParts.length}` });
          runningJobId = nextJob.id;
          await executeFacelessAutopilotJob(nextJob, { ...normalizedParts[i], publish: true });
        }
      })();
      return sendJson(res, 202, {
        ok: true,
        mode,
        totalParts: normalizedParts.length,
        jobId: firstJob.id,
        job: publicJob(firstJob),
      });
    } catch (err) {
      return sendJson(res, 400, { error: err instanceof Error ? err.message : "Could not queue custom story." });
    }
  });

  middlewares.use("/api/faceless/run", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    if (runningJobId) {
      return sendJson(res, 409, {
        error: "Another Autopilot or Publish job is currently running. Wait for it to finish first.",
        jobId: runningJobId,
      });
    }
    try {
      const body = await readJsonBody(req);
      const job = createJob("faceless", { trigger: body.publish ? "faceless-publish" : "faceless-preview" });
      runningJobId = job.id;
      void executeFacelessAutopilotJob(job, body);
      return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
    } catch (err) {
      return sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" });
    }
  });
}

export function autopilotPlugin() {
  return {
    name: "ranking-shorts-autopilot",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}
