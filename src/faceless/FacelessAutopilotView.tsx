import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Film,
  Loader2,
  Mic,
  Music,
  Play,
  Power,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  Volume2,
} from "lucide-react";
import { apiJson, apiUrl, pollJobUntilDone, type AutopilotJob } from "../lib/autopilot";
import { ART_STYLES, CAPTION_STYLES, COLOR_GRADES, MUSIC_TRACKS, NICHE_PRESETS, VOICE_PERSONAS, getStaticVoiceSampleUrl } from "./data";
import { musicEngine, uploadCustomVoiceClip, voiceEngine } from "./audioEngine";
import type { MusicTrackId, VoicePersonaId } from "./types";

interface FacelessAutopilotConfig {
  niches: string[];
  artStyle: string;
  captionStyle: string;
  colorGrade: string;
  voicePersona: VoicePersonaId | "auto";
  musicTrack: string;
  musicVolume: number;
  voiceVolume: number;
  sfxEnabled: boolean;
  tiktokViralSound?: boolean;
  tiktokViralSoundDb?: number;
  tiktokViralSoundQuery?: string;
  multiPartSeries?: boolean;
  partsPerStory?: number;
  customHashtags: string;
  watermark: string;
  youtubeChannelHandle: string;
  platforms: { youtube: boolean; tiktok: boolean };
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

interface FacelessRunRecord {
  id: string;
  createdAt: string;
  niche: string;
  title: string;
  artStyle: string;
  captionStyle: string;
  voicePersona: string;
  musicTrack: string;
  status: "running" | "done" | "error";
  exportFileName: string | null;
  exportUrl: string | null;
  qa?: {
    passed: boolean;
    width: number;
    height: number;
    duration: number;
    avDriftMs: number;
    meanVolumeDb: number;
    maxVolumeDb: number;
  } | null;
  publishResults?: {
    youtube?: { status: string; url?: string | null; message: string };
    tiktok?: { status: string; message: string };
  } | null;
  error?: string | null;
}

interface Props {
  onNotify: (msg: string) => void;
}

export default function FacelessAutopilotView({ onNotify }: Props) {
  const [config, setConfig] = useState<FacelessAutopilotConfig | null>(null);
  const [runs, setRuns] = useState<FacelessRunRecord[]>([]);
  const [activeJob, setActiveJob] = useState<AutopilotJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewQa, setPreviewQa] = useState<FacelessRunRecord["qa"]>(null);
  const [previewTitle, setPreviewTitle] = useState<string>("");
  const [playingTrack, setPlayingTrack] = useState<MusicTrackId | null>(null);
  const [voiceTestState, setVoiceTestState] = useState<"idle" | "loading" | "speaking">("idle");
  const [recordingMic, setRecordingMic] = useState(false);
  const [customVoiceFile, setCustomVoiceFile] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const loadState = useCallback(async () => {
    try {
      const data = await apiJson<{
        config: FacelessAutopilotConfig;
        history: { runs: FacelessRunRecord[] };
        activeJob: AutopilotJob | null;
      }>("/api/faceless/state");
      setConfig(data.config);
      setRuns(data.history?.runs || []);
      setActiveJob(data.activeJob);
      setServerError(null);
      const latestWithVideo = (data.history?.runs || []).find((r) => r.exportUrl);
      if (latestWithVideo && !previewUrl) {
        setPreviewUrl(apiUrl(latestWithVideo.exportUrl!));
        setPreviewQa(latestWithVideo.qa || null);
        setPreviewTitle(latestWithVideo.title);
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Local Vividly Vibe server offline.");
    } finally {
      setLoading(false);
    }
  }, [previewUrl]);

  useEffect(() => {
    void loadState();
    return () => {
      musicEngine.stop();
      voiceEngine.stop();
    };
  }, [loadState]);

  const updateConfig = async (partial: Record<string, unknown>) => {
    try {
      const res = await apiJson<{ config: FacelessAutopilotConfig }>("/api/faceless/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(partial),
      });
      setConfig(res.config);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not save Faceless Autopilot config.");
    }
  };

  const toggleNiche = (nicheName: string) => {
    if (!config) return;
    const exists = config.niches.includes(nicheName);
    const next = exists ? config.niches.filter((n) => n !== nicheName) : [...config.niches, nicheName];
    if (!next.length) return;
    void updateConfig({ niches: next });
  };

  const handleToggleMicRecord = async () => {
    if (recordingMic && recorderRef.current) {
      recorderRef.current.stop();
      setRecordingMic(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        try {
          const uploaded = await uploadCustomVoiceClip(blob, "my-voice-autopilot.webm");
          setCustomVoiceFile(uploaded.fileName);
          onNotify("Saved your voice recording! Click Test Voice or Render Test Episode to hear it.");
        } catch (err) {
          onNotify(err instanceof Error ? err.message : "Could not save voice recording.");
        }
      };
      recorderRef.current = rec;
      rec.start();
      setRecordingMic(true);
    } catch {
      onNotify("Microphone access denied — you can also upload an MP3/WAV voice file instead.");
    }
  };

  const handleVoiceFileUpload = async (file: File | null) => {
    if (!file) return;
    try {
      const uploaded = await uploadCustomVoiceClip(file, file.name);
      setCustomVoiceFile(uploaded.fileName);
      onNotify(`Uploaded "${file.name}" as My Own Voice!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not upload voice file.");
    }
  };

  const handleRunEpisode = async (publish: boolean) => {
    if (!config) return;
    musicEngine.stop();
    voiceEngine.stop();
    try {
      const res = await apiJson<{ jobId: string; job: AutopilotJob }>("/api/faceless/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publish,
          customVoiceFiles:
            config.voicePersona === "my-voice" && customVoiceFile
              ? [customVoiceFile, customVoiceFile, customVoiceFile, customVoiceFile]
              : undefined,
        }),
      });
      setActiveJob(res.job);
      const finished = await pollJobUntilDone(res.jobId, (j) => setActiveJob(j), 1200);
      await loadState();
      if (finished.status === "done" && finished.result?.exportUrl) {
        setPreviewUrl(apiUrl(finished.result.exportUrl));
        const qa = (finished.result as unknown as { qa?: FacelessRunRecord["qa"] }).qa || null;
        setPreviewQa(qa);
        setPreviewTitle(finished.result.title || "Faceless Episode");
        onNotify(
          publish
            ? `QA-verified episode "${finished.result.title}" published!`
            : `Test episode "${finished.result.title}" rendered & passed QA! Watch & listen below.`,
        );
      } else if (finished.error) {
        onNotify(finished.error);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not run Faceless Autopilot.");
    }
  };

  if (loading) {
    return (
      <div className="mx-auto flex max-w-6xl items-center justify-center py-20 text-sm text-zinc-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-violet-400" />
        Loading FacelessStudio Autopilot…
      </div>
    );
  }

  if (serverError || !config) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="fs-glass rounded-2xl border-amber-500/30 p-6 text-center">
          <p className="text-sm font-bold text-amber-300">Local 24/7 Server Not Reachable</p>
          <p className="mt-2 text-xs text-zinc-400">{serverError || "Start VividlyVibeStudio on http://localhost:5173 to use Faceless Autopilot."}</p>
        </div>
      </div>
    );
  }

  const running = activeJob?.status === "running";
  const effectiveVoiceId: VoicePersonaId = config.voicePersona === "auto" ? "deep-cinematic" : config.voicePersona;
  const selectedVoice = VOICE_PERSONAS.find((v) => v.id === effectiveVoiceId) || VOICE_PERSONAS[0];
  const sampleTrackId: MusicTrackId = (config.musicTrack === "auto" ? "olympus-rise" : config.musicTrack) as MusicTrackId;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header + Master Toggle */}
      <div className="fs-glass flex flex-col justify-between gap-4 rounded-2xl p-6 md:flex-row md:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-[11px] font-bold text-violet-200">
            <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />
            <span>24/7 Faceless Reels Autopilot · $0 AI Credits</span>
          </div>
          <h1 className="mt-2 text-2xl font-black text-white sm:text-3xl">FacelessStudio Auto-Pilot</h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-400">
            Automatically scripts, renders `1080×1920` Ken Burns visuals + word-by-word captions, narrates with free Neural AI
            voices (or your own voice), mixes ducked no-copyright music + transition SFX, runs Pre-Publish QA, and posts to YouTube Shorts &amp; TikTok.
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
          <button
            type="button"
            onClick={() =>
              void updateConfig({
                schedule: { ...config.schedule, enabled: !config.schedule.enabled },
                regenerateSlots: !config.schedule.enabled,
              })
            }
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-extrabold shadow-lg transition ${
              config.schedule.enabled
                ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-zinc-950 shadow-emerald-500/25"
                : "border border-white/15 bg-zinc-900 text-zinc-200 hover:border-violet-400"
            }`}
          >
            <Power className="h-4 w-4" />
            {config.schedule.enabled ? "Auto-Pilot ACTIVE (Click to Pause)" : "Auto-Pilot PAUSED (Preview First)"}
          </button>
          <span className="text-[11px] text-zinc-400">
            {config.schedule.enabled
              ? `Next slots: ${(config.schedule.todaySlots || []).join(" · ") || "Generating…"}`
              : "Test style & audio below before turning Auto-Pilot ON"}
          </span>
        </div>
      </div>

      {/* Built-In 5-Agent Zero-Credit Local Production Pipeline */}
      <div className="fs-glass rounded-2xl p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-white">Built-In Autonomous Production Agents (Runs Locally · $0 AI Credits)</h2>
            <p className="text-xs text-zinc-400">All 5 specialist agents run directly inside your local website server — zero Antigravity credits spent.</p>
          </div>
          <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-300">
            5 Agents Armed Locally
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { name: "1. Story & Part Agent", role: "Splits stories into viral Part 1 → Part 2 → Part 3 cliffhanger arcs" },
            { name: "2. 3D Animation Agent", role: "Renders 3D Pixar/Lego camera orbits + 4K AI scenes & Ken Burns" },
            { name: "3. Voice & Audio Agent", role: "8 free 48kHz Neural voices / My Own Voice + ducked music + SFX" },
            { name: "4. Video Editor Agent", role: "Speech-synced cuts, word-by-word captions, Part badges & 1080p MP4" },
            { name: "5. QA & Auto-Post Agent", role: "Verifies <50ms sync & -14 LUFS loudness, then posts 6–10/day" },
          ].map((ag) => (
            <div key={ag.name} className="rounded-xl border border-white/10 bg-zinc-900/75 p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-violet-200">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {ag.name}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-zinc-400">{ag.role}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Style, Voice, Music & Schedule Controls */}
        <div className="space-y-5 lg:col-span-7">
          {/* Niches */}
          <div className="fs-glass rounded-2xl p-5">
            <h2 className="text-sm font-extrabold text-white">1. Active Story Niches</h2>
            <p className="mt-0.5 text-xs text-zinc-400">Autopilot rotates across your selected niches without repeating titles.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {NICHE_PRESETS.map((n) => {
                const active = config.niches.includes(n.name);
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => toggleNiche(n.name)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "border-violet-500 bg-violet-500/20 text-white"
                        : "border-white/10 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {n.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Episode Style & Audio Inspection Controls */}
          <div className="fs-glass space-y-4 rounded-2xl p-5">
            <h2 className="text-sm font-extrabold text-white">2. Episode Style, Narrator Voice &amp; Free Music</h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Art Style</span>
                <select
                  value={config.artStyle}
                  onChange={(e) => void updateConfig({ artStyle: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                >
                  <option value="auto">Auto-Match Niche (All 4)</option>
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
                  value={config.captionStyle}
                  onChange={(e) => void updateConfig({ captionStyle: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                >
                  <option value="auto">Auto-Match Niche</option>
                  {CAPTION_STYLES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Color Grade</span>
                <select
                  value={config.colorGrade}
                  onChange={(e) => void updateConfig({ colorGrade: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                >
                  <option value="auto">Auto-Match Niche</option>
                  {COLOR_GRADES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Free Neural AI Reader Voices + My Own Voice */}
            <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Mic className="h-4 w-4 text-violet-400" />
                  <span>Episode Reader Voice (100% Free No-Copyright Neural AI or My Own Voice)</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (voiceTestState !== "idle") {
                      voiceEngine.stop();
                      setVoiceTestState("idle");
                      return;
                    }
                    setVoiceTestState("loading");
                    voiceEngine.setMuted(false);
                    voiceEngine.setVolume(1.0);
                    voiceEngine.speak(
                      selectedVoice.sampleLine,
                      effectiveVoiceId,
                      () => setVoiceTestState("idle"),
                      config.voicePersona === "my-voice" ? customVoiceFile || undefined : undefined,
                      () => setVoiceTestState("speaking"),
                    );
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-[11px] font-bold transition ${
                    voiceTestState === "speaking"
                      ? "animate-pulse border-fuchsia-400 bg-fuchsia-600 text-white"
                      : voiceTestState === "loading"
                        ? "border-violet-400 bg-violet-600/30 text-violet-100"
                        : "border-violet-500/40 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25"
                  }`}
                >
                  {voiceTestState === "loading" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : voiceTestState === "speaking" ? (
                    <Square className="h-3 w-3 fill-current" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                  {voiceTestState === "loading"
                    ? "Loading Voice…"
                    : voiceTestState === "speaking"
                      ? "Stop Voice"
                      : "Test Reader Voice"}
                </button>
              </div>

              <select
                value={config.voicePersona}
                onChange={(e) => void updateConfig({ voicePersona: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
              >
                <option value="auto">Auto-Match Each Niche (Best Neural Voice per Story)</option>
                {VOICE_PERSONAS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} — {v.badge}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] text-zinc-400">
                {config.voicePersona === "auto"
                  ? "Automatically selects Christopher for Mythology, Ryan for Scary Stories, Andrew/Emma for Anime, Sonia for History, Eric for Heists, and Brian/Guy for Viral Stories."
                  : selectedVoice.description}
              </p>

              {/* Native 48kHz WAV Audio Player Bar for guaranteed audible preview */}
              {getStaticVoiceSampleUrl(effectiveVoiceId) && (
                <audio
                  key={effectiveVoiceId}
                  controls
                  src={getStaticVoiceSampleUrl(effectiveVoiceId) || ""}
                  className="mt-2.5 h-8 w-full"
                />
              )}

              {/* My Own Voice Recorder & Uploader */}
              {config.voicePersona === "my-voice" && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/10 p-3">
                  <button
                    type="button"
                    onClick={() => void handleToggleMicRecord()}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      recordingMic ? "animate-pulse bg-red-600 text-white" : "bg-fuchsia-600 text-white hover:brightness-110"
                    }`}
                  >
                    {recordingMic ? <Square className="h-3 w-3 fill-current" /> : <Mic className="h-3.5 w-3.5" />}
                    {recordingMic ? "Stop Recording" : "Record My Voice"}
                  </button>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-violet-400">
                    <Upload className="h-3.5 w-3.5" />
                    Upload MP3/WAV
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => void handleVoiceFileUpload(e.target.files?.[0] || null)}
                    />
                  </label>

                  {customVoiceFile && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Ready ({customVoiceFile})
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Free No-Copyright Procedural Background Music + SFX */}
            <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Music className="h-4 w-4 text-fuchsia-400" />
                  <span>100% No-Copyright Music + Auto Voice Ducking</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    musicEngine.unlock();
                    musicEngine.setMuted(false);
                    const started = musicEngine.togglePreview(sampleTrackId, () => setPlayingTrack(null));
                    setPlayingTrack(started ? sampleTrackId : null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/15 px-3 py-1 text-[11px] font-bold text-fuchsia-200 hover:bg-fuchsia-500/25"
                >
                  {playingTrack ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3 fill-current" />}
                  {playingTrack ? "Stop Preview" : "Test Music"}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  value={config.musicTrack}
                  onChange={(e) => void updateConfig({ musicTrack: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                >
                  <option value="auto">Auto-Match Niche (All 5 Free Tracks)</option>
                  {MUSIC_TRACKS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.genre} · {m.bpm} BPM)
                    </option>
                  ))}
                </select>

                <label className="flex flex-col justify-center">
                  <div className="mb-1 flex justify-between text-[11px] text-zinc-400">
                    <span>Music Level Under Voice</span>
                    <span className="font-mono font-bold text-zinc-200">{Math.round((config.musicVolume || 0.28) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={55}
                    value={Math.round((config.musicVolume || 0.28) * 100)}
                    onChange={(e) => void updateConfig({ musicVolume: Number(e.target.value) / 100 })}
                    className="w-full accent-fuchsia-500"
                  />
                </label>
              </div>

              <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={config.sfxEnabled}
                  onChange={(e) => void updateConfig({ sfxEnabled: e.target.checked })}
                  className="h-4 w-4 accent-violet-500"
                />
                <span>Include cinematic scene-cut swoosh &amp; impact SFX (100% copyright-free)</span>
              </label>

              {/* TikTok Viral Trending Music Layer (Background bed under 100% Main Voice + Main Music!) */}
              <div className="mt-3 space-y-2.5 rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/10 p-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-fuchsia-100">
                  <input
                    type="checkbox"
                    checked={config.tiktokViralSound !== false}
                    onChange={(e) => void updateConfig({ tiktokViralSound: e.target.checked })}
                    className="h-4 w-4 accent-fuchsia-500"
                  />
                  <span>TikTok Viral Music in Background (Main Voice + Main Music Plays on Top at 100%)</span>
                </label>
                {config.tiktokViralSound !== false && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <div className="mb-1 flex justify-between text-[11px] text-fuchsia-200/80">
                        <span>Viral BG Sound Level</span>
                        <span className="font-mono font-bold text-white">{config.tiktokViralSoundDb ?? -24} dB</span>
                      </div>
                      <input
                        type="range"
                        min={-38}
                        max={-10}
                        step={2}
                        value={config.tiktokViralSoundDb ?? -24}
                        onChange={(e) => void updateConfig({ tiktokViralSoundDb: Number(e.target.value) })}
                        className="w-full accent-fuchsia-400"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[11px] text-fuchsia-200/80">Optional Sound Mood (blank = Top For You Viral)</span>
                      <input
                        type="text"
                        value={config.tiktokViralSoundQuery || ""}
                        onChange={(e) => void updateConfig({ tiktokViralSoundQuery: e.target.value })}
                        placeholder="Auto top trending (or e.g. epic, phonk, dark)"
                        className="w-full rounded-lg border border-white/15 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-white placeholder-zinc-500 outline-none focus:border-fuchsia-400"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Schedule & Channels */}
          <div className="fs-glass space-y-4 rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-violet-400" />
              <h2 className="text-sm font-extrabold text-white">3. Daily Schedule, Channels &amp; Hashtags</h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Videos / Day (6–16 Max)</span>
                <select
                  value={
                    config.schedule.minPerDay === 6 && config.schedule.maxPerDay === 10
                      ? "6-10"
                      : config.schedule.minPerDay === 8 && config.schedule.maxPerDay === 12
                        ? "8-12"
                        : config.schedule.minPerDay === 10 && config.schedule.maxPerDay === 14
                          ? "10-14"
                          : String(config.schedule.maxPerDay)
                  }
                  onChange={(e) => {
                    if (e.target.value.includes("-")) {
                      const [lo, hi] = e.target.value.split("-").map(Number);
                      void updateConfig({
                        schedule: { ...config.schedule, minPerDay: lo, maxPerDay: hi },
                        regenerateSlots: true,
                      });
                    } else {
                      const n = Number(e.target.value);
                      void updateConfig({
                        schedule: { ...config.schedule, minPerDay: n, maxPerDay: n },
                        regenerateSlots: true,
                      });
                    }
                  }}
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="8-12">8–12 videos / day (High Growth)</option>
                  <option value="6-10">6–10 videos / day (Auto-Pilot)</option>
                  <option value="10-14">10–14 videos / day (Ultra Scale)</option>
                  {[1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16].map((n) => (
                    <option key={n} value={String(n)}>
                      {n} episode{n > 1 ? "s" : ""} / day
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Window Start</span>
                <input
                  type="time"
                  value={config.schedule.windowStart}
                  onChange={(e) => void updateConfig({ schedule: { ...config.schedule, windowStart: e.target.value }, regenerateSlots: true })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Window End</span>
                <input
                  type="time"
                  value={config.schedule.windowEnd}
                  onChange={(e) => void updateConfig({ schedule: { ...config.schedule, windowEnd: e.target.value }, regenerateSlots: true })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-violet-500/25 bg-violet-500/10 px-3.5 py-2.5">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-violet-100">
                <input
                  type="checkbox"
                  checked={config.multiPartSeries !== false}
                  onChange={(e) => void updateConfig({ multiPartSeries: e.target.checked })}
                  className="h-4 w-4 accent-violet-500"
                />
                <span>Auto-Split Stories Into Parts (Part 1 → Part 2 → Part 3 Finale)</span>
              </label>
              {config.multiPartSeries !== false && (
                <select
                  value={config.partsPerStory || 3}
                  onChange={(e) => void updateConfig({ partsPerStory: Number(e.target.value) })}
                  className="rounded-lg border border-white/15 bg-zinc-950 px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  <option value={2}>2 Parts (Part 1 &amp; 2)</option>
                  <option value={3}>3 Parts (Part 1, 2 &amp; 3 Finale)</option>
                </select>
              )}
            </div>

            <div className="flex flex-wrap gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-200">
                <input
                  type="checkbox"
                  checked={config.platforms.youtube}
                  onChange={(e) => void updateConfig({ platforms: { ...config.platforms, youtube: e.target.checked } })}
                  className="h-4 w-4 accent-violet-500"
                />
                YouTube Shorts ({config.youtubeChannelHandle})
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-200">
                <input
                  type="checkbox"
                  checked={config.platforms.tiktok}
                  onChange={(e) => void updateConfig({ platforms: { ...config.platforms, tiktok: e.target.checked } })}
                  className="h-4 w-4 accent-fuchsia-500"
                />
                TikTok Normal Video (@vividly.vibe)
              </label>
            </div>

            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Locked Hashtags</span>
              <input
                type="text"
                value={config.customHashtags}
                onChange={(e) => void updateConfig({ customHashtags: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-violet-300 outline-none focus:border-violet-500"
              />
            </label>
          </div>
        </div>

        {/* Right: QA Test Render, Built-In Preview Player & Recent Runs */}
        <div className="space-y-5 lg:col-span-5">
          <div className="fs-glass space-y-4 rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-extrabold text-white">Pre-Publish QA &amp; Live Preview</h2>
              </div>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                1080×1920 · -14 LUFS
              </span>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={running}
                onClick={() => void handleRunEpisode(false)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-3 text-xs font-bold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110 disabled:opacity-50"
              >
                {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
                Render &amp; QA Test (No Post)
              </button>
              <button
                type="button"
                disabled={running}
                onClick={() => void handleRunEpisode(true)}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                Generate &amp; Publish Now
              </button>
            </div>

            {/* Live Job Progress */}
            {activeJob && (
              <div className="rounded-xl border border-violet-500/30 bg-zinc-950/90 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-violet-200">{activeJob.stage}</span>
                  <span className="font-mono text-zinc-400">{Math.round((activeJob.progress || 0) * 100)}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all"
                    style={{ width: `${Math.round((activeJob.progress || 0) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Inline Preview Player so user can check style, voice, music & sync BEFORE posting! */}
            {previewUrl ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-bold text-white">{previewTitle || "Latest Rendered Episode"}</span>
                  {previewQa?.passed && (
                    <span className="shrink-0 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      QA PASS · {previewQa.avDriftMs}ms sync · {previewQa.meanVolumeDb}dB
                    </span>
                  )}
                </div>
                <div className="mx-auto max-w-[290px] overflow-hidden rounded-2xl border border-white/10 bg-black">
                  <video src={previewUrl} controls playsInline className="block aspect-[9/16] w-full" />
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/15 bg-zinc-950/60 p-8 text-center">
                <Film className="mx-auto mb-2 h-7 w-7 text-zinc-500" />
                <p className="text-xs font-semibold text-zinc-300">No test episode rendered yet</p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Click &ldquo;Render &amp; QA Test (No Post)&rdquo; to watch and listen to a full 1080×1920 episode first.
                </p>
              </div>
            )}
          </div>

          {/* Recent Faceless Runs */}
          {runs.length > 0 && (
            <div className="fs-glass rounded-2xl p-5">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-zinc-400">Recent Faceless Renders</h3>
              <div className="space-y-2">
                {runs.slice(0, 5).map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-zinc-900/70 p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-white">{r.title}</div>
                      <div className="text-[11px] text-zinc-400">
                        {r.niche} · {r.voicePersona} · {r.musicTrack}
                      </div>
                    </div>
                    {r.exportUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewUrl(apiUrl(r.exportUrl!));
                          setPreviewQa(r.qa || null);
                          setPreviewTitle(r.title);
                        }}
                        className="shrink-0 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-[11px] font-bold text-violet-200 hover:bg-violet-500/25"
                      >
                        Preview
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
