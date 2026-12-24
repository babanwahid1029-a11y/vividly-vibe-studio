import { apiUrl } from "./autopilot";

export interface Clip {
  id: string;
  file: File | null;
  url: string | null;
  text: string;
  subtitle: string;
  /** Free video framing controls (1 = default fit/fill, 0.5..2.5 = zoom). */
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  duration: number;
  /** false when this browser cannot play the file (it can still be exported). */
  previewable: boolean;
}

let counter = 0;
export const newId = () => `clip-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export const emptyClip = (): Clip => ({
  id: newId(),
  file: null,
  url: null,
  text: "",
  subtitle: "",
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  width: 0,
  height: 0,
  duration: 0,
  previewable: true,
});

export const ACCEPT = "video/*,.mp4,.mov,.webm,.m4v,.mkv,.avi";

export function isVideoFile(f: File) {
  return f.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|mkv|avi|3gp)$/i.test(f.name);
}

/** Downloads a YouTube Shorts, TikTok, or Instagram Reels link via the local server. */
export async function fetchVideoFromUrl(url: string): Promise<{ file: File; title: string }> {
  const res = await fetch(apiUrl("/api/fetch-video"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: url.trim() }),
  });
  if (!res.ok) {
    let msg = "Could not fetch that video link.";
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const rawName = res.headers.get("X-Video-Filename");
  const rawTitle = res.headers.get("X-Video-Title");
  const fileName = rawName ? decodeURIComponent(rawName) : "imported-clip.mp4";
  const title = rawTitle ? decodeURIComponent(rawTitle) : "";
  const file = new File([blob], fileName, { type: blob.type || "video/mp4" });
  return { file, title };
}

/** Reads dimensions and duration in the browser. Resolves even if the format can't be previewed. */
export function readMetadata(url: string): Promise<{ width: number; height: number; duration: number; previewable: boolean }> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const done = (ok: boolean) => {
      resolve({
        width: ok ? v.videoWidth : 0,
        height: ok ? v.videoHeight : 0,
        duration: ok && isFinite(v.duration) ? v.duration : 0,
        previewable: ok && v.videoWidth > 0,
      });
      v.removeAttribute("src");
      v.load();
    };
    const timer = setTimeout(() => done(false), 15000);
    v.onloadedmetadata = () => {
      if (isFinite(v.duration) && v.duration > 0) {
        clearTimeout(timer);
        done(true);
        return;
      }
      // Some WebM files have no duration header: seek to the end to discover it.
      v.ondurationchange = () => {
        if (isFinite(v.duration) && v.duration > 0) {
          v.ondurationchange = null;
          clearTimeout(timer);
          done(true);
        }
      };
      v.currentTime = 1e7;
    };
    v.onerror = () => {
      clearTimeout(timer);
      done(false);
    };
    v.src = url;
  });
}

export function formatTime(s: number) {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

export function shuffled<T>(items: T[]): T[] {
  if (items.length < 2) return items.slice();
  const same = (a: T[]) => a.every((x, i) => x === items[i]);
  let out: T[];
  do {
    out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
  } while (same(out)); // always produce a genuinely new arrangement
  return out;
}
