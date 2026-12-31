import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileText,
  Mic,
  MicOff,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  ART_STYLES,
  CAPTION_STYLES,
  COLOR_GRADES,
  MUSIC_TRACKS,
  VOICE_PERSONAS,
  buildSrtFromEpisode,
} from "./data";
import { musicEngine, uploadCustomVoiceClip, voiceEngine } from "./audioEngine";
import { FACELESS_H, FACELESS_W, SCENE_DURATION, TOTAL_DURATION, onSceneArtLoaded, preloadEpisodeArt, renderEpisodeFrame } from "./canvasRenderer";
import type { Episode, Series } from "./types";

interface Props {
  series: Series[];
  episodes: Episode[];
  selectedSeriesId: string;
  selectedEpisodeId: string;
  autoPlaySignal: number;
  onSelectSeries: (id: string) => void;
  onSelectEpisode: (id: string) => void;
  onUpdateEpisode: (id: string, patch: Partial<Episode>) => void;
  onGenerateEpisode: (seriesId: string) => void;
  onRegenerateScript: (episodeId: string) => void;
  onPostNow: (episodeId: string) => void;
  onNotify: (msg: string) => void;
}

export default function StudioView({
  series,
  episodes,
  selectedSeriesId,
  selectedEpisodeId,
  autoPlaySignal,
  onSelectSeries,
  onSelectEpisode,
  onUpdateEpisode,
  onGenerateEpisode,
  onRegenerateScript,
  onPostNow,
  onNotify,
}: Props) {
  const activeSeries = series.find((s) => s.id === selectedSeriesId) || series[0];
  const seriesEpisodes = episodes.filter((e) => e.seriesId === activeSeries?.id);
  const episode =
    episodes.find((e) => e.id === selectedEpisodeId) || seriesEpisodes[0] || episodes[0];

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(0);
  const lastSpokenSceneRef = useRef<number>(-1);
  const timeRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [voiceVolume, setVoiceVolume] = useState(90);
  const [musicVolume, setMusicVolume] = useState(55);
  const [eqBars, setEqBars] = useState<number[]>(() => Array(12).fill(0.12));
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [testingTrack, setTestingTrack] = useState(false);
  const [recordingSceneIdx, setRecordingSceneIdx] = useState<number | null>(null);
  const micRecorderRef = useRef<MediaRecorder | null>(null);
  const micChunksRef = useRef<BlobPart[]>([]);

  const episodeRef = useRef(episode);
  episodeRef.current = episode;
  const voiceEnabledRef = useRef(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;
  const musicEnabledRef = useRef(musicEnabled);
  musicEnabledRef.current = musicEnabled;

  // Keep engine volumes synced
  useEffect(() => {
    voiceEngine.setVolume(voiceVolume / 100);
    voiceEngine.setMuted(!voiceEnabled);
  }, [voiceVolume, voiceEnabled]);

  useEffect(() => {
    musicEngine.setVolume(musicVolume / 100);
    musicEngine.setMuted(!musicEnabled);
  }, [musicVolume, musicEnabled]);

  // Draw current frame whenever episode properties or scrub position change
  const drawAt = useCallback((t: number) => {
    const canvas = canvasRef.current;
    const ep = episodeRef.current;
    if (!canvas || !ep) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderEpisodeFrame(ctx, ep, t);
  }, []);

  useEffect(() => {
    if (episode?.artStyle) preloadEpisodeArt(episode.artStyle);
    drawAt(timeRef.current);
    return onSceneArtLoaded(() => drawAt(timeRef.current));
  }, [
    episode?.id,
    episode?.artStyle,
    episode?.captionStyle,
    episode?.colorGrade,
    episode?.scenes,
    episode?.title,
    drawAt,
  ]);

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    musicEngine.stop();
    voiceEngine.stop();
    lastSpokenSceneRef.current = -1;
  }, []);

  const startPlayback = useCallback(
    (fromTime?: number) => {
      const ep = episodeRef.current;
      if (!ep) return;
      const startAt = typeof fromTime === "number" ? fromTime : timeRef.current >= TOTAL_DURATION - 0.1 ? 0 : timeRef.current;
      timeRef.current = startAt;
      setCurrentTime(startAt);
      lastTickRef.current = performance.now();

      // Unlock & launch audio synchronously inside click handler
      musicEngine.unlock();
      if (musicEnabledRef.current) {
        musicEngine.setMuted(false);
        musicEngine.start(ep.musicTrack);
      } else {
        musicEngine.stop();
      }

      const startScene = Math.min(3, Math.floor(startAt / SCENE_DURATION));
      lastSpokenSceneRef.current = startScene;
      if (voiceEnabledRef.current && ep.scenes[startScene]) {
        voiceEngine.setMuted(false);
        voiceEngine.speak(
          ep.scenes[startScene],
          ep.voicePersona,
          undefined,
          ep.voicePersona === "my-voice" ? ep.customVoiceFiles?.[startScene] : undefined,
        );
      }

      setIsPlaying(true);
    },
    [],
  );

  // Trigger autoplay when launched from Showcase card or Create Series wizard
  useEffect(() => {
    if (autoPlaySignal > 0 && episode) {
      stopPlayback();
      startPlayback(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlaySignal]);

  // Stop audio on unmount
  useEffect(() => () => stopPlayback(), [stopPlayback]);

  // Switch active track live if music track changes during playback
  useEffect(() => {
    if (isPlaying && episode && musicEnabled) {
      musicEngine.start(episode.musicTrack);
    }
  }, [isPlaying, episode?.musicTrack, musicEnabled]);

  // Animation loop
  useEffect(() => {
    if (!isPlaying) return;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTickRef.current) / 1000);
      lastTickRef.current = now;
      const nextT = timeRef.current + dt;

      if (nextT >= TOTAL_DURATION) {
        timeRef.current = TOTAL_DURATION;
        setCurrentTime(TOTAL_DURATION);
        drawAt(TOTAL_DURATION - 0.01);
        stopPlayback();
        return;
      }

      timeRef.current = nextT;
      setCurrentTime(nextT);
      drawAt(nextT);

      // Speak each new 4-second beat synchronously on scene boundary + play transition swoosh SFX!
      const sceneIdx = Math.min(3, Math.floor(nextT / SCENE_DURATION));
      const ep = episodeRef.current;
      if (sceneIdx !== lastSpokenSceneRef.current && ep) {
        lastSpokenSceneRef.current = sceneIdx;
        if (sceneIdx > 0 && musicEnabledRef.current) {
          musicEngine.playTransitionSfx();
        }
        if (voiceEnabledRef.current && ep.scenes[sceneIdx]) {
          voiceEngine.speak(
            ep.scenes[sceneIdx],
            ep.voicePersona,
            undefined,
            ep.voicePersona === "my-voice" ? ep.customVoiceFiles?.[sceneIdx] : undefined,
          );
        }
      }

      // Live equalizer HUD bars
      const bars = musicEngine.getEqualizerBars(12);
      if (voiceEngine.isSpeaking() && voiceEnabledRef.current) {
        const pulse = 0.35 + Math.abs(Math.sin(now * 0.014)) * 0.5;
        setEqBars(bars.map((b, i) => Math.max(b, pulse * (0.65 + ((i * 7) % 5) * 0.09))));
      } else {
        setEqBars(bars);
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    lastTickRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, drawAt, stopPlayback]);

  // Spacebar Play/Pause shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        if (isPlaying) stopPlayback();
        else startPlayback();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isPlaying, startPlayback, stopPlayback]);

  const handleScrub = (val: number) => {
    timeRef.current = val;
    setCurrentTime(val);
    drawAt(val);
    const sceneIdx = Math.min(3, Math.floor(val / SCENE_DURATION));
    lastSpokenSceneRef.current = sceneIdx;
    if (isPlaying && voiceEnabled && episode?.scenes[sceneIdx]) {
      voiceEngine.speak(
        episode.scenes[sceneIdx],
        episode.voicePersona,
        undefined,
        episode.voicePersona === "my-voice" ? episode.customVoiceFiles?.[sceneIdx] : undefined,
      );
    }
  };

  const handleRecordSceneVoice = async (sceneIdx: number) => {
    if (!episode) return;
    if (recordingSceneIdx === sceneIdx && micRecorderRef.current) {
      micRecorderRef.current.stop();
      setRecordingSceneIdx(null);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      micChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) micChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(micChunksRef.current, { type: rec.mimeType || "audio/webm" });
        try {
          const uploaded = await uploadCustomVoiceClip(blob, `scene-${sceneIdx + 1}.webm`);
          const nextFiles = [...(episode.customVoiceFiles || ["", "", "", ""])] as [string, string, string, string];
          nextFiles[sceneIdx] = uploaded.fileName;
          onUpdateEpisode(episode.id, { voicePersona: "my-voice", customVoiceFiles: nextFiles });
          onNotify(`Recorded your own voice for Scene ${sceneIdx + 1}!`);
        } catch (err) {
          onNotify(err instanceof Error ? err.message : "Could not save voice recording.");
        }
      };
      micRecorderRef.current = rec;
      rec.start();
      setRecordingSceneIdx(sceneIdx);
    } catch {
      onNotify("Microphone permission denied — you can upload an MP3/WAV voice file instead.");
    }
  };

  const handleUploadSceneVoice = async (sceneIdx: number, file: File | null) => {
    if (!episode || !file) return;
    try {
      const uploaded = await uploadCustomVoiceClip(file, file.name);
      const nextFiles = [...(episode.customVoiceFiles || ["", "", "", ""])] as [string, string, string, string];
      nextFiles[sceneIdx] = uploaded.fileName;
      onUpdateEpisode(episode.id, { voicePersona: "my-voice", customVoiceFiles: nextFiles });
      onNotify(`Attached "${file.name}" to Scene ${sceneIdx + 1}!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not upload voice clip.");
    }
  };

  // Real .webm export combining canvas.captureStream(30) + Unified Web Audio Mixer (Neural Voice / My Own Voice + Ducked Music + Transition SFX!)
  const handleExportWebm = async () => {
    if (!canvasRef.current || !episode || exporting) return;
    if (typeof MediaRecorder === "undefined") {
      onNotify("MediaRecorder is not supported in this browser.");
      return;
    }

    stopPlayback();
    setExporting(true);
    setExportPct(0);

    try {
      const canvas = canvasRef.current;
      musicEngine.unlock();
      musicEngine.setMuted(!musicEnabled);
      musicEngine.setVolume(Math.max(0.25, musicVolume / 100));
      voiceEngine.setMuted(!voiceEnabled);
      voiceEngine.setVolume(voiceVolume / 100);

      // Pre-load all 4 scenes' real Neural AI (or My Own Voice) audio buffers so recording has 100% locked voice + music!
      const sceneBuffers: Array<AudioBuffer | null> = voiceEnabled
        ? await Promise.all(
            episode.scenes.map((line, i) =>
              voiceEngine.loadAudioBuffer(
                line,
                episode.voicePersona,
                episode.voicePersona === "my-voice" ? episode.customVoiceFiles?.[i] : undefined,
              ),
            ),
          )
        : [null, null, null, null];

      if (musicEnabled) musicEngine.start(episode.musicTrack);

      const videoStream = canvas.captureStream(30);
      const audioStream = musicEngine.getRecordingStream();
      const combined = new MediaStream([...videoStream.getVideoTracks(), ...audioStream.getAudioTracks()]);

      const preferredTypes = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      const recorder = new MediaRecorder(combined, mimeType ? { mimeType, videoBitsPerSecond: 4_500_000 } : undefined);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
      });

      recorder.start(200);
      const startMs = performance.now();
      let triggeredScene = -1;

      await new Promise<void>((resolve) => {
        const stepExport = (now: number) => {
          const elapsed = (now - startMs) / 1000;
          if (elapsed >= TOTAL_DURATION) {
            renderEpisodeFrame(canvas.getContext("2d")!, episode, TOTAL_DURATION - 0.01);
            setExportPct(100);
            resolve();
            return;
          }
          const sIdx = Math.min(3, Math.floor(elapsed / SCENE_DURATION));
          if (sIdx !== triggeredScene) {
            triggeredScene = sIdx;
            if (sIdx > 0 && musicEnabled) musicEngine.playTransitionSfx();
            const buf = sceneBuffers[sIdx];
            if (buf && voiceEnabled) voiceEngine.playBuffer(buf);
          }
          renderEpisodeFrame(canvas.getContext("2d")!, episode, elapsed);
          setCurrentTime(elapsed);
          setExportPct(Math.round((elapsed / TOTAL_DURATION) * 100));
          requestAnimationFrame(stepExport);
        };
        requestAnimationFrame(stepExport);
      });

      recorder.stop();
      voiceEngine.stop();
      musicEngine.stop();
      const blob = await done;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug = episode.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "faceless-reel";
      a.href = url;
      a.download = `${slug}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onNotify(`Exported ${slug}.webm with narrator voice, ducked music & SFX!`);
    } catch (err) {
      voiceEngine.stop();
      musicEngine.stop();
      onNotify(err instanceof Error ? err.message : "Failed to export .webm video.");
    } finally {
      setExporting(false);
      setExportPct(0);
    }
  };

  const handleDownloadSrt = () => {
    if (!episode) return;
    const srt = buildSrtFromEpisode(episode);
    const blob = new Blob([srt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = episode.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "episode";
    a.href = url;
    a.download = `${slug}.srt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    onNotify("Downloaded .SRT subtitle file.");
  };

  const handleCopyCaption = async () => {
    if (!episode) return;
    try {
      await navigator.clipboard.writeText(`${episode.postCaption}\n\n${episode.hashtags}`.trim());
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 1800);
      onNotify("Caption & hashtags copied to clipboard!");
    } catch {
      onNotify("Could not copy automatically — select the text manually.");
    }
  };

  if (!episode) return null;

  const activeSceneIdx = Math.min(3, Math.floor(Math.min(TOTAL_DURATION - 0.01, currentTime) / SCENE_DURATION));
  const statusPillClass = (st: Episode["status"]) =>
    st === "Posted"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
      : st === "Scheduled"
        ? "bg-violet-500/20 text-violet-300 border-violet-500/30"
        : "bg-amber-500/20 text-amber-300 border-amber-500/30";

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Series Switcher & Episodes */}
        <aside className="space-y-4 lg:col-span-3">
          <div className="fs-glass rounded-2xl p-4">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-zinc-400">Your Series</h2>
            <div className="space-y-1.5">
              {series.map((s) => {
                const selected = s.id === activeSeries?.id;
                const count = episodes.filter((e) => e.seriesId === s.id).length;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      stopPlayback();
                      onSelectSeries(s.id);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                      selected
                        ? "border-violet-500/60 bg-violet-500/15 text-white"
                        : "border-white/5 bg-zinc-900/50 text-zinc-300 hover:border-white/15 hover:bg-zinc-900"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold">{s.title}</div>
                      <div className="truncate text-[11px] text-zinc-400">
                        {s.niche} · {s.cadence}
                      </div>
                    </div>
                    <span className="ml-2 shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="fs-glass rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Episodes</h2>
              {activeSeries && (
                <button
                  type="button"
                  onClick={() => {
                    stopPlayback();
                    onGenerateEpisode(activeSeries.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2.5 py-1 text-[11px] font-bold text-white shadow transition hover:brightness-110"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Generate
                </button>
              )}
            </div>

            <div className="fs-scrollbar max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {seriesEpisodes.map((ep) => {
                const selected = ep.id === episode.id;
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => {
                      stopPlayback();
                      timeRef.current = 0;
                      setCurrentTime(0);
                      onSelectEpisode(ep.id);
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-violet-500 bg-violet-500/15"
                        : "border-white/5 bg-zinc-900/60 hover:border-white/15"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-violet-300">EP #{ep.number}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusPillClass(ep.status)}`}>
                        {ep.status}
                      </span>
                    </div>
                    <div className="mt-1 line-clamp-1 text-xs font-bold text-white">{ep.title}</div>
                    <div className="mt-1 text-[11px] text-zinc-400">{ep.scheduledFor}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* CENTER COLUMN: 9:16 HTML5 Canvas Player & Mixer */}
        <section className="flex flex-col items-center space-y-4 lg:col-span-5">
          {/* Player Frame */}
          <div className="fs-glass relative w-full max-w-[360px] overflow-hidden rounded-3xl p-3 shadow-2xl shadow-violet-950/30">
            <div className="relative overflow-hidden rounded-2xl bg-black">
              <canvas
                ref={canvasRef}
                width={FACELESS_W}
                height={FACELESS_H}
                onClick={() => (isPlaying ? stopPlayback() : startPlayback())}
                className="block aspect-[9/16] w-full cursor-pointer"
              />

              {/* Top Status & Time Pills */}
              <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/65 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
                  <span className={`h-2 w-2 rounded-full ${isPlaying ? "animate-pulse bg-fuchsia-400" : "bg-zinc-400"}`} />
                  Scene {activeSceneIdx + 1}/4
                </span>
                <span className="rounded-full border border-white/15 bg-black/65 px-2.5 py-1 font-mono text-[11px] font-bold text-zinc-100 backdrop-blur-md">
                  00:{String(Math.floor(currentTime)).padStart(2, "0")} / 00:{TOTAL_DURATION}
                </span>
              </div>

              {/* Export Progress Overlay */}
              {exporting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 backdrop-blur-sm">
                  <Sparkles className="mb-2 h-8 w-8 animate-spin text-violet-400" />
                  <div className="text-sm font-bold text-white">Recording .webm + Audio…</div>
                  <div className="mt-2 h-2 w-44 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all"
                      style={{ width: `${exportPct}%` }}
                    />
                  </div>
                  <div className="mt-1 font-mono text-xs text-violet-300">{exportPct}%</div>
                </div>
              )}

              {/* Bottom Live Animated Equalizer HUD */}
              {isPlaying && (musicEnabled || voiceEnabled) && (
                <div className="pointer-events-none absolute bottom-12 left-1/2 flex -translate-x-1/2 items-end gap-1 rounded-full border border-white/15 bg-black/65 px-3.5 py-1.5 backdrop-blur-md">
                  {eqBars.map((level, idx) => (
                    <span
                      key={idx}
                      className="w-1 rounded-full bg-gradient-to-t from-violet-500 to-fuchsia-400 transition-all duration-75"
                      style={{ height: `${Math.max(4, Math.round(level * 22))}px` }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Scrubber */}
            <div className="mt-3 px-1">
              <input
                type="range"
                min={0}
                max={TOTAL_DURATION}
                step={0.05}
                value={currentTime}
                onChange={(e) => handleScrub(parseFloat(e.target.value))}
                aria-label="Timeline scrubber"
                className="w-full accent-violet-500"
              />
              <div className="mt-1 flex justify-between text-[10px] font-semibold text-zinc-500">
                <span>Beat 1</span>
                <span>Beat 2</span>
                <span>Beat 3</span>
                <span>Beat 4</span>
              </div>
            </div>

            {/* Transport Controls */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => (isPlaying ? stopPlayback() : startPlayback())}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                  {isPlaying ? "Pause" : "Play"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopPlayback();
                    startPlayback(0);
                  }}
                  title="Restart"
                  className="rounded-xl border border-white/10 bg-zinc-900 p-2 text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setVoiceEnabled((v) => !v)}
                  title="Toggle AI Voice"
                  className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                    voiceEnabled
                      ? "border-violet-500/40 bg-violet-500/15 text-violet-200"
                      : "border-white/10 bg-zinc-900 text-zinc-500"
                  }`}
                >
                  {voiceEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                  Voice
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMusicEnabled((m) => {
                      const next = !m;
                      if (!next) musicEngine.stop();
                      else if (isPlaying) musicEngine.start(episode.musicTrack);
                      return next;
                    });
                  }}
                  title="Toggle Background Music"
                  className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                    musicEnabled
                      ? "border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200"
                      : "border-white/10 bg-zinc-900 text-zinc-500"
                  }`}
                >
                  {musicEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  Music
                </button>
              </div>
            </div>

            {/* Volume Mixer Sliders */}
            <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl border border-white/5 bg-zinc-900/70 p-3">
              <label className="block">
                <div className="mb-1 flex justify-between text-[11px] text-zinc-400">
                  <span>Voice Vol</span>
                  <span className="font-mono font-bold text-zinc-200">{voiceVolume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={voiceVolume}
                  onChange={(e) => setVoiceVolume(Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </label>
              <label className="block">
                <div className="mb-1 flex justify-between text-[11px] text-zinc-400">
                  <span>Music Vol</span>
                  <span className="font-mono font-bold text-zinc-200">{musicVolume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={musicVolume}
                  onChange={(e) => setMusicVolume(Number(e.target.value))}
                  className="w-full accent-fuchsia-500"
                />
              </label>
            </div>

            {/* Quick Live Color Grade Pills */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {COLOR_GRADES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onUpdateEpisode(episode.id, { colorGrade: g.id })}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    episode.colorGrade === g.id
                      ? "border-violet-500 bg-violet-500/20 text-white"
                      : "border-white/10 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full bg-gradient-to-r ${g.swatch}`} />
                  {g.name}
                </button>
              ))}
            </div>

            {/* Export .webm + Post Now */}
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportWebm}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-zinc-900 px-3.5 py-2.5 text-xs font-bold text-white transition hover:border-violet-400 hover:bg-zinc-800 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {exporting ? `Exporting ${exportPct}%` : "Export .webm"}
              </button>
              <button
                type="button"
                onClick={() => onPostNow(episode.id)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-3.5 py-2.5 text-xs font-bold text-zinc-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110"
              >
                <Send className="h-3.5 w-3.5" />
                {episode.status === "Posted" ? "Posted ✓" : "Post Now"}
              </button>
            </div>

            <p className="mt-2.5 text-center text-[11px] text-zinc-500">
              Tip: Press <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">Space</kbd> to Play/Pause
            </p>
          </div>
        </section>

        {/* RIGHT COLUMN: Editable Episode Controls */}
        <section className="space-y-4 lg:col-span-4">
          <div className="fs-glass space-y-4 rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-white">Episode Style &amp; Audio</h2>
              <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusPillClass(episode.status)}`}>
                {episode.status}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Art Style</span>
                <select
                  value={episode.artStyle}
                  onChange={(e) => onUpdateEpisode(episode.id, { artStyle: e.target.value as Episode["artStyle"] })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                >
                  {ART_STYLES.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Caption Style</span>
                <select
                  value={episode.captionStyle}
                  onChange={(e) => onUpdateEpisode(episode.id, { captionStyle: e.target.value as Episode["captionStyle"] })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                >
                  {CAPTION_STYLES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Narrator Voice + Speak button */}
            <div>
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Narrator Voice</span>
              <div className="flex gap-2">
                <select
                  value={episode.voicePersona}
                  onChange={(e) => onUpdateEpisode(episode.id, { voicePersona: e.target.value as Episode["voicePersona"] })}
                  className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                >
                  {VOICE_PERSONAS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    voiceEngine.setMuted(false);
                    voiceEngine.speak(
                      episode.scenes[activeSceneIdx] || episode.title,
                      episode.voicePersona,
                      undefined,
                      episode.voicePersona === "my-voice" ? episode.customVoiceFiles?.[activeSceneIdx] : undefined,
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-2 text-xs font-bold text-violet-200 transition hover:bg-violet-500/25"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Speak
                </button>
              </div>
            </div>

            {/* No-Copyright Track + Test button */}
            <div>
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                No-Copyright Soundtrack
              </span>
              <div className="flex gap-2">
                <select
                  value={episode.musicTrack}
                  onChange={(e) => onUpdateEpisode(episode.id, { musicTrack: e.target.value as Episode["musicTrack"] })}
                  className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                >
                  {MUSIC_TRACKS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.genre} · {m.bpm} BPM)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    musicEngine.unlock();
                    musicEngine.setMuted(false);
                    const playing = musicEngine.togglePreview(episode.musicTrack, () => setTestingTrack(false));
                    setTestingTrack(playing);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/15 px-3 py-2 text-xs font-bold text-fuchsia-200 transition hover:bg-fuchsia-500/25"
                >
                  {testingTrack ? <Square className="h-3 w-3 fill-current" /> : <Music className="h-3.5 w-3.5" />}
                  {testingTrack ? "Stop" : "Test"}
                </button>
              </div>
            </div>
          </div>

          {/* 4 Live-Synced Scene Scripts */}
          <div className="fs-glass space-y-3 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-white">4-Beat Script (Live Synced)</h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    stopPlayback();
                    onRegenerateScript(episode.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:border-violet-400"
                >
                  <RefreshCw className="h-3 w-3" />
                  New Script
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSrt}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:border-violet-400"
                >
                  <FileText className="h-3 w-3" />
                  .SRT
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {episode.scenes.map((sceneText, idx) => {
                const isActive = idx === activeSceneIdx;
                return (
                  <div
                    key={idx}
                    className={`rounded-xl border p-2.5 transition ${
                      isActive ? "border-violet-500/60 bg-violet-500/10" : "border-white/5 bg-zinc-900/60"
                    }`}
                  >
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider">
                      <span className={isActive ? "text-violet-300" : "text-zinc-500"}>
                        Scene {idx + 1} · {idx * 4}s–{(idx + 1) * 4}s
                        {episode.customVoiceFiles?.[idx] ? " · My Voice ✓" : ""}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleRecordSceneVoice(idx)}
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            recordingSceneIdx === idx
                              ? "animate-pulse bg-red-600 text-white"
                              : "bg-white/10 text-fuchsia-200 hover:bg-fuchsia-500/30"
                          }`}
                        >
                          <Mic className="h-2.5 w-2.5" />
                          {recordingSceneIdx === idx ? "Stop" : "My Voice"}
                        </button>
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200 hover:bg-violet-500/30">
                          <Upload className="h-2.5 w-2.5" />
                          Audio
                          <input
                            type="file"
                            accept="audio/*"
                            className="hidden"
                            onChange={(e) => void handleUploadSceneVoice(idx, e.target.files?.[0] || null)}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleScrub(idx * 4 + 0.1)}
                          className="text-zinc-400 hover:text-white"
                        >
                          Jump
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={sceneText}
                      onChange={(e) => {
                        const next = [...episode.scenes] as [string, string, string, string];
                        next[idx] = e.target.value;
                        onUpdateEpisode(episode.id, { scenes: next });
                      }}
                      className="w-full resize-none rounded-lg border border-white/5 bg-zinc-950/80 p-2 text-xs text-zinc-100 outline-none focus:border-violet-500"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Auto-Post Caption & Hashtags */}
          <div className="fs-glass space-y-3 rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-white">Auto-Post Caption &amp; Hashtags</h2>
              <button
                type="button"
                onClick={handleCopyCaption}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:border-violet-400"
              >
                {copiedCaption ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copiedCaption ? "Copied" : "Copy"}
              </button>
            </div>
            <textarea
              rows={2}
              value={episode.postCaption}
              onChange={(e) => onUpdateEpisode(episode.id, { postCaption: e.target.value })}
              className="w-full resize-none rounded-xl border border-white/10 bg-zinc-900 p-2.5 text-xs text-zinc-100 outline-none focus:border-violet-500"
            />
            <input
              type="text"
              value={episode.hashtags}
              onChange={(e) => onUpdateEpisode(episode.id, { hashtags: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-violet-300 outline-none focus:border-violet-500"
            />
          </div>
        </section>
      </div>
    </div>
  );
}
