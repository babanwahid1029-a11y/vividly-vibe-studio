export interface AutopilotConfig {
  topics: string[];
  sources: string[];
  clipCount: number;
  maxClipSeconds: number;
  shuffleOrder: boolean;
  comedyMode: boolean;
  copyrightGuard: boolean;
  countdownReveal: boolean;
  subscribeCta: boolean;
  watermark: string;
  tiktokViralSound?: boolean;
  tiktokViralSoundDb?: number;
  tiktokViralSoundQuery?: string;
  platforms: {
    youtube: boolean;
    tiktok: boolean;
  };
  visibility: "public" | "unlisted" | "private";
  madeForKids: boolean;
  autoPublishAfterRender: boolean;
  schedule: {
    enabled: boolean;
    minPerDay: number;
    maxPerDay: number;
    windowStart: string;
    windowEnd: string;
    todayDate: string | null;
    todaySlots: string[];
    completedSlots: string[];
  };
}

export interface PlatformPublishResult {
  status: "published" | "needs_login" | "error";
  url?: string | null;
  message: string;
}

export interface BlockedCopyrightItem {
  id: string;
  title: string;
  uploader: string;
  reason: string;
  blockedAt: string;
}

export interface AutopilotRunRecord {
  id: string;
  createdAt: string;
  topic: string;
  title: string;
  clipCount: number;
  status: "running" | "done" | "error";
  exportFileName: string | null;
  exportUrl: string | null;
  publishResults: {
    youtube?: PlatformPublishResult;
    tiktok?: PlatformPublishResult;
  } | null;
  error: string | null;
}

export interface DiscoveredClipItem {
  id: string;
  source: string;
  sourceUrl: string;
  text: string;
  subtitle?: string;
  fileName: string;
  duration: number;
  width: number;
  height: number;
  downloadUrl: string;
}

export interface SocialMetadata {
  youtubeTitle: string;
  tiktokCaption: string;
  description: string;
  hashtags: string[];
  tiktokHashtags?: string[];
}

export interface AutopilotJob {
  id: string;
  kind: "discover" | "autopilot" | "publish" | "brand";
  status: "running" | "done" | "error";
  stage: string;
  progress: number;
  logs: Array<{ time: string; message: string }>;
  createdAt: string;
  finishedAt: string | null;
  result: {
    batchId?: string;
    topic?: string;
    title?: string;
    social?: SocialMetadata;
    copyrightSkipped?: number;
    clips?: DiscoveredClipItem[];
    exportFileName?: string;
    exportUrl?: string;
    exportSize?: number;
    clipCount?: number;
    fileName?: string;
    publishResults?: {
      youtube?: PlatformPublishResult;
      tiktok?: PlatformPublishResult;
    } | null;
  } | null;
  error: string | null;
}

export interface StudioSessionStatus {
  browserOpen: boolean;
  youtube: { connected: boolean; detail: string };
  tiktok: { connected: boolean; detail: string };
}

export interface BrandAssets {
  logoUrl: string | null;
  bannerUrl: string | null;
}

export function getApiBase(): string {
  try {
    const saved = localStorage.getItem("vividly_api_base");
    if (saved) return saved.replace(/\/+$/, "");
  } catch {
    /* ignore */
  }
  // When opened on GitHub Pages (static hosting), route Autopilot API calls
  // straight to the user's live 24/7 local Vividly Vibe server on port 5173!
  if (typeof window !== "undefined" && !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname)) {
    return "http://localhost:5173";
  }
  return "";
}

export function apiUrl(path: string): string {
  const base = getApiBase();
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(url), init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function getAutopilotState() {
  return apiJson<{
    config: AutopilotConfig;
    history: {
      usedVideoIds: string[];
      blockedCopyrightIds: string[];
      blockedCopyrightLog: BlockedCopyrightItem[];
      runs: AutopilotRunRecord[];
    };
    activeJob: AutopilotJob | null;
    brand: BrandAssets;
  }>("/api/autopilot/state");
}

export function saveAutopilotConfig(partial: Partial<AutopilotConfig> & { regenerateSlots?: boolean }) {
  return apiJson<{ config: AutopilotConfig }>("/api/autopilot/config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(partial),
  });
}

export function startDiscoverJob(payload: {
  topic?: string;
  sources?: string[];
  clipCount?: number;
  maxClipSeconds?: number;
  customUrls?: string[];
  shuffleOrder?: boolean;
  comedyMode?: boolean;
  copyrightGuard?: boolean;
  customHashtags?: string;
}) {
  return apiJson<{ jobId: string; job: AutopilotJob }>("/api/autopilot/discover", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function startFullAutopilot(payload: {
  topic?: string;
  sources?: string[];
  clipCount?: number;
  maxClipSeconds?: number;
  customUrls?: string[];
  shuffleOrder?: boolean;
  comedyMode?: boolean;
  copyrightGuard?: boolean;
  countdownReveal?: boolean;
  subscribeCta?: boolean;
  platforms?: { youtube: boolean; tiktok: boolean };
  visibility?: "public" | "unlisted" | "private";
  madeForKids?: boolean;
  publish?: boolean;
  watermark?: string;
}) {
  return apiJson<{ jobId: string; job: AutopilotJob }>("/api/autopilot/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function getJobStatus(jobId: string) {
  return apiJson<{ job: AutopilotJob }>(`/api/autopilot/job/${encodeURIComponent(jobId)}`);
}

export async function pollJobUntilDone(
  jobId: string,
  onUpdate: (job: AutopilotJob) => void,
  intervalMs = 1100,
): Promise<AutopilotJob> {
  while (true) {
    const { job } = await getJobStatus(jobId);
    onUpdate(job);
    if (job.status !== "running") return job;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

export async function fetchClipAsFile(item: DiscoveredClipItem): Promise<File> {
  const res = await fetch(apiUrl(item.downloadUrl));
  if (!res.ok) throw new Error(`Could not load clip ${item.fileName}`);
  const blob = await res.blob();
  return new File([blob], item.fileName || "clip.mp4", { type: blob.type || "video/mp4" });
}

export async function saveExportedBlob(blob: Blob, fileName: string): Promise<{ fileName: string; url: string; size: number }> {
  const res = await fetch(apiUrl("/api/exports/save"), {
    method: "POST",
    headers: {
      "Content-Type": "video/mp4",
      "X-Video-Filename": encodeURIComponent(fileName),
    },
    body: blob,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Could not save video for publishing.");
  return data;
}

export function getStudioSessionStatus() {
  return apiJson<StudioSessionStatus>("/api/publish/status");
}

export function connectStudioAccount(platform: "youtube" | "tiktok") {
  return apiJson<{ ok: boolean; platform: string; url: string; message: string }>("/api/publish/connect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ platform }),
  });
}

export function startPublishJob(payload: {
  fileName: string;
  title?: string;
  youtubeTitle: string;
  tiktokCaption: string;
  description: string;
  visibility: "public" | "unlisted" | "private";
  madeForKids: boolean;
  platforms: { youtube: boolean; tiktok: boolean };
  clipCount?: number;
}) {
  return apiJson<{ jobId: string; job: AutopilotJob }>("/api/publish/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function applyVividlyVibeBranding(platforms: { youtube: boolean; tiktok: boolean }) {
  return apiJson<{ jobId: string; job: AutopilotJob }>("/api/brand/apply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ platforms }),
  });
}
