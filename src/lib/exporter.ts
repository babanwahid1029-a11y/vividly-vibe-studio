// Real, local video rendering with FFmpeg compiled to WebAssembly.
// Each clip is normalised to 1080x1920 / 30fps / H.264 + AAC stereo with its
// text overlay burned in, then all segments are joined losslessly into one MP4.
import { FFmpeg, FFFSType } from "@ffmpeg/ffmpeg";
import { toBlobURL } from "@ffmpeg/util";
import { H, HEADER_H, W, layoutVideo, renderOverlay } from "./frame";

export interface ExportClip {
  file: File;
  text: string;
  subtitle?: string;
  scale?: number;
  offsetX?: number;
  offsetY?: number;
  width: number;
  height: number;
  duration: number;
}

export interface ExportProgress {
  stage: string;
  /** 0..1 */
  progress: number;
}

export class ExportCancelled extends Error {
  constructor() {
    super("Export cancelled");
  }
}

let ffmpeg: FFmpeg | null = null;
let loading: Promise<FFmpeg> | null = null;
let logSink: ((line: string) => void) | null = null;
let progressSink: ((timeUs: number) => void) | null = null;

const params = new URLSearchParams(location.search);
const DEBUG = params.has("debug");

// Default to single-threaded @ffmpeg/core: @ffmpeg/core-mt deadlocks in libx264
// pthreads on filter_complex pipelines in Chromium. Opt-in via ?mt for testing.
export const isMultiThreaded = () =>
  params.has("mt") && typeof SharedArrayBuffer !== "undefined" && self.crossOriginIsolated === true;

async function loadFFmpeg(): Promise<FFmpeg> {
  if (ffmpeg) return ffmpeg;
  if (loading) return loading;
  loading = (async () => {
    const instance = new FFmpeg();
    instance.on("log", ({ message }) => {
      if (DEBUG) console.log("[ffmpeg]", message);
      logSink?.(message);
    });
    instance.on("progress", ({ time }) => progressSink?.(time));
    const mt = isMultiThreaded();
    const base = `${import.meta.env.BASE_URL}ffmpeg/${mt ? "mt" : "st"}`;
    const config: Parameters<FFmpeg["load"]>[0] = {
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
    };
    if (mt) config.workerURL = await toBlobURL(`${base}/ffmpeg-core.worker.js`, "text/javascript");
    await instance.load(config);
    ffmpeg = instance;
    return instance;
  })();
  try {
    return await loading;
  } finally {
    loading = null;
  }
}

function resetFFmpeg() {
  try {
    ffmpeg?.terminate();
  } catch {
    /* already gone */
  }
  ffmpeg = null;
}

/** Cancels a running export immediately. */
export function cancelExport() {
  cancelled = true;
  resetFFmpeg();
}
let cancelled = false;

interface Probe {
  width: number;
  height: number;
  duration: number;
  hasAudio: boolean;
}

function parseProbe(log: string): Probe {
  const dur = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(log);
  const duration = dur ? +dur[1] * 3600 + +dur[2] * 60 + parseFloat(dur[3]) : 0;
  const vid = /Stream #\d+:\d+.*?Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(log);
  let width = vid ? +vid[1] : 0;
  let height = vid ? +vid[2] : 0;
  const rot = /rotation of (-?\d+(?:\.\d+)?) degrees/.exec(log) ?? /rotate\s*:\s*(-?\d+)/.exec(log);
  if (rot && Math.abs(Math.round(parseFloat(rot[1]))) % 180 === 90) [width, height] = [height, width];
  const hasAudio = /Stream #\d+:\d+.*?Audio:/.test(log);
  return { width, height, duration, hasAudio };
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(async (b) => (b ? resolve(new Uint8Array(await b.arrayBuffer())) : reject(new Error("Could not render text overlay"))), "image/png"),
  );
}

function friendlyError(err: unknown, clipNo: number | null, tail: string): Error {
  const raw = err instanceof Error ? err.message : String(err);
  const where = clipNo ? ` while processing clip #${clipNo}` : "";
  if (/memory|OOM|out of bounds|Aborted|RangeError|allocation/i.test(raw + tail)) {
    return new Error(
      `Your browser ran out of memory${where}. Try shorter or lower-resolution clips, close other tabs, or export fewer clips at a time.`,
    );
  }
  if (/Invalid data found|could not find codec|Unsupported codec|moov atom not found|Decoder .* not found/i.test(tail)) {
    return new Error(`Clip #${clipNo ?? "?"} could not be read. The file may be damaged or use an unsupported codec. Try converting it to a standard MP4.`);
  }
  return new Error(`Export failed${where}. ${raw}`);
}

export interface ExportOptions {
  headerHeight?: number;
  showRanking?: boolean;
  watermark?: string;
  countdownReveal?: boolean;
  subscribeCta?: boolean;
}

export async function exportVideo(
  title: string,
  clips: ExportClip[],
  onProgress: (p: ExportProgress) => void,
  options: ExportOptions = {},
): Promise<Blob> {
  if (!clips.length) throw new Error("Add at least one video first.");
  cancelled = false;
  const n = clips.length;
  const SEG_WEIGHT = 0.96;
  let log: string[] = [];
  logSink = (line) => {
    log.push(line);
    if (log.length > 400) log = log.slice(-300);
  };
  const tail = () => log.slice(-40).join("\n");
  const check = () => {
    if (cancelled) throw new ExportCancelled();
  };

  onProgress({ stage: "Loading video engine…", progress: 0 });
  let ff: FFmpeg;
  try {
    ff = await loadFFmpeg();
  } catch (e) {
    check();
    throw new Error(`The video engine could not start in this browser. ${e instanceof Error ? e.message : ""}`);
  }
  check();

  const segments: string[] = [];
  let clipNo: number | null = null;
  try {
    for (let i = 0; i < n; i++) {
      clipNo = i + 1;
      const clip = clips[i];
      const base = i / n;
      onProgress({ stage: `Rendering clip ${i + 1} of ${n}…`, progress: base * SEG_WEIGHT });

      // Mount the file without copying it into memory (handles large files).
      const dir = `/in${i}`;
      const ext = (clip.file.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
      const inName = `clip.${ext}`;
      let inPath = `${dir}/${inName}`;
      let mounted = false;
      await ff.createDir(dir);
      try {
        await ff.mount(FFFSType.WORKERFS, { blobs: [{ name: inName, data: clip.file }] }, dir);
        mounted = true;
      } catch {
        inPath = `/input${i}.${ext}`;
        await ff.writeFile(inPath, new Uint8Array(await clip.file.arrayBuffer()));
      }
      check();

      // Probe streams.
      log = [];
      await ff.exec(["-hide_banner", "-i", inPath]);
      const probe = parseProbe(log.join("\n"));
      if (!probe.width || !probe.height) throw new Error(`No video stream found in "${clip.file.name}".`);
      let duration = probe.duration > 0 ? probe.duration : clip.duration;
      if (!(duration > 0)) {
        // No duration header: decode once to measure it.
        log = [];
        await ff.exec(["-hide_banner", "-i", inPath, "-map", "0:v:0", "-f", "null", "-"]);
        const times = [...log.join("\n").matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
        const t = times.at(-1);
        duration = t ? +t[1] * 3600 + +t[2] * 60 + parseFloat(t[3]) : 0;
        check();
      }
      if (!(duration > 0)) throw new Error(`Could not read the duration of "${clip.file.name}".`);

      const headerH = Math.max(0, Math.min(560, Math.round(options.headerHeight ?? HEADER_H)));
      // Text overlay, rendered with the same code as the preview.
      const overlay = renderOverlay({
        title,
        items: clips.map((c) => c.text),
        activeIndex: i,
        subtitle: clip.subtitle || "",
        headerHeight: headerH,
        showRanking: options.showRanking ?? true,
        watermark: options.watermark,
        countdownReveal: options.countdownReveal ?? false,
        subscribeCta: options.subscribeCta ?? true,
      });
      const rect = layoutVideo(probe.width, probe.height, headerH, {
        scale: clip.scale ?? 1,
        offsetX: clip.offsetX ?? 0,
        offsetY: clip.offsetY ?? 0,
      });
      const ovPath = `/overlay${i}.png`;
      await ff.writeFile(ovPath, await canvasToPng(overlay.canvas));

      const d = duration.toFixed(3);
      // Universal overlay-based composition handles arbitrary zoom (0.4x..2.6x) and X/Y pan cleanly.
      const video =
        rect.mode === "fit"
          ? `[0:v]split=2[bgsrc][fgsrc];` +
            `[bgsrc]scale=108:192:force_original_aspect_ratio=increase,crop=108:192,boxblur=4:2,scale=${W}:${H},colorchannelmixer=rr=0.55:gg=0.55:bb=0.55,setsar=1[bg];` +
            `[fgsrc]scale=${rect.w}:${rect.h},setsar=1[fg];` +
            `[bg][fg]overlay=${rect.x}:${rect.y}:shortest=1[base]`
          : `color=c=black:s=${W}x${H}:r=30:d=${d}[bg];` +
            `[0:v]scale=${rect.w}:${rect.h},setsar=1[fg];` +
            `[bg][fg]overlay=${rect.x}:${rect.y}:shortest=1[base]`;
      const audio = probe.hasAudio
        ? `[0:a:0]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${d},atrim=0:${d}[a]`
        : `anullsrc=r=44100:cl=stereo,atrim=0:${d}[a]`;
      const filter = `${video};[base][1:v]overlay=0:0:format=auto,fps=30,format=yuv420p[v];${audio}`;

      const seg = `/seg${i}.mp4`;
      progressSink = (timeUs) => {
        if (timeUs < 0 || timeUs > duration * 1e6 * 2) return;
        const p = Math.min(1, Math.max(0, timeUs / 1e6 / duration));
        onProgress({ stage: `Rendering clip ${i + 1} of ${n}…`, progress: (base + p / n) * SEG_WEIGHT });
      };
      log = [];
      const code = await ff.exec([
        "-hide_banner", "-y",
        "-i", inPath,
        "-i", ovPath,
        "-filter_complex", filter,
        "-map", "[v]", "-map", "[a]",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-profile:v", "high", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2",
        "-video_track_timescale", "30000",
        seg,
      ]);
      progressSink = null;
      check();
      if (code !== 0) throw new Error(tail().split("\n").filter(Boolean).slice(-3).join(" "));
      segments.push(seg);

      // Free memory before the next clip.
      await ff.deleteFile(ovPath).catch(() => {});
      if (mounted) await ff.unmount(dir).catch(() => {});
      else await ff.deleteFile(inPath).catch(() => {});
      await ff.deleteDir(dir).catch(() => {});
    }

    clipNo = null;
    onProgress({ stage: "Joining clips into one video…", progress: SEG_WEIGHT });
    await ff.writeFile("/list.txt", segments.map((s) => `file '${s}'`).join("\n"));
    log = [];
    const code = await ff.exec(["-hide_banner", "-y", "-f", "concat", "-safe", "0", "-i", "/list.txt", "-c", "copy", "-movflags", "+faststart", "/output.mp4"]);
    check();
    if (code !== 0) throw new Error(tail().split("\n").filter(Boolean).slice(-3).join(" "));
    const data = (await ff.readFile("/output.mp4")) as Uint8Array;
    onProgress({ stage: "Done", progress: 1 });

    for (const s of segments) await ff.deleteFile(s).catch(() => {});
    await ff.deleteFile("/list.txt").catch(() => {});
    await ff.deleteFile("/output.mp4").catch(() => {});
    return new Blob([data as BlobPart], { type: "video/mp4" });
  } catch (err) {
    if (cancelled || err instanceof ExportCancelled) throw new ExportCancelled();
    const friendly = friendlyError(err, clipNo, tail());
    resetFFmpeg(); // start fresh next time, releasing all memory
    throw friendly;
  } finally {
    logSink = null;
    progressSink = null;
  }
}
