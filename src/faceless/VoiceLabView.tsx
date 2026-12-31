import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Mic,
  Play,
  Sparkles,
  Square,
  Upload,
  Volume2,
} from "lucide-react";
import { apiJson, apiUrl } from "../lib/autopilot";
import { VOICE_PERSONAS, getStaticVoiceSampleUrl } from "./data";
import { musicEngine, uploadCustomVoiceClip, voiceEngine } from "./audioEngine";
import type { VoicePersonaId } from "./types";

interface Props {
  activeVoice: VoicePersonaId;
  onSelectVoice: (voiceId: VoicePersonaId) => void;
  onNotify: (msg: string) => void;
}

const CALIBRATION_SCRIPT =
  "Hey everyone, welcome back to Vividly Vibe. Before time had a name, one hidden legend changed history forever. Stay until the very end because number one will blow your mind.";

export default function VoiceLabView({ activeVoice, onSelectVoice, onNotify }: Props) {
  const [masterVoiceUrl, setMasterVoiceUrl] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [savingVoice, setSavingVoice] = useState(false);
  const [playingVoiceId, setPlayingVoiceId] = useState<VoicePersonaId | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const loadMasterProfile = useCallback(async () => {
    try {
      const res = await apiJson<{ hasMaster: boolean; url: string | null }>("/api/faceless/my-voice-profile");
      if (res.hasMaster && res.url) {
        setMasterVoiceUrl(`${apiUrl(res.url)}?t=${Date.now()}`);
      }
    } catch {
      /* ignore if offline */
    }
  }, []);

  useEffect(() => {
    void loadMasterProfile();
    return () => {
      voiceEngine.stop();
      if (timerRef.current) clearInterval(timerRef.current);
      if (meterRafRef.current) cancelAnimationFrame(meterRafRef.current);
    };
  }, [loadMasterProfile]);

  const stopMeter = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  };

  const handleToggleRecord = async () => {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      stopMeter();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const updateMeter = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        setMicLevel(Math.min(100, Math.round(peak * 220)));
        meterRafRef.current = requestAnimationFrame(updateMeter);
      };
      meterRafRef.current = requestAnimationFrame(updateMeter);

      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        stopMeter();
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        setSavingVoice(true);
        try {
          const saved = await uploadCustomVoiceClip(blob, "my-voice-master.webm");
          setMasterVoiceUrl(`${apiUrl(saved.url)}?t=${Date.now()}`);
          onSelectVoice("my-voice");
          onNotify("Your voice sample is saved & cleaned to 48kHz broadcast WAV!");
        } catch (err) {
          onNotify(err instanceof Error ? err.message : "Could not save your voice recording.");
        } finally {
          setSavingVoice(false);
        }
      };

      recorderRef.current = rec;
      rec.start();
      setRecSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch {
      onNotify("Microphone blocked in this browser tab — use Upload Voice Memo (MP3/WAV/M4A) right beside it!");
    }
  };

  const handleUploadMaster = async (file: File | null) => {
    if (!file) return;
    setSavingVoice(true);
    try {
      const saved = await uploadCustomVoiceClip(file, `my-voice-master.${file.name.split(".").pop() || "mp3"}`);
      setMasterVoiceUrl(`${apiUrl(saved.url)}?t=${Date.now()}`);
      onSelectVoice("my-voice");
      onNotify(`Saved "${file.name}" as your Master Voice Profile!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not upload voice sample.");
    } finally {
      setSavingVoice(false);
    }
  };

  const handleTestVoice = (id: VoicePersonaId, sampleLine: string) => {
    musicEngine.unlock();
    if (playingVoiceId === id) {
      voiceEngine.stop();
      setPlayingVoiceId(null);
      return;
    }
    setPlayingVoiceId(id);
    voiceEngine.setMuted(false);
    voiceEngine.setVolume(1.0);
    voiceEngine.speak(
      sampleLine,
      id,
      () => setPlayingVoiceId(null),
      id === "my-voice" ? "my-voice-master.wav" : undefined,
      () => setPlayingVoiceId(id),
    );
  };

  const freeVoices = VOICE_PERSONAS.filter((v) => v.id !== "my-voice");

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-[11px] font-bold text-violet-200">
          <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />
          <span>48kHz Broadcast WAV · 100% Free &amp; Downloadable</span>
        </div>
        <h1 className="mt-2 text-2xl font-black text-white sm:text-3xl">Voice Lab &amp; My Own Voice</h1>
        <p className="mt-1 max-w-2xl text-xs text-zinc-400">
          Record a short sample of your own voice (or upload a voice memo from your phone) AND preview or download any of
          our 8 free, unlimited, no-copyright Neural AI narrator voices.
        </p>
      </div>

      {/* SECTION 1: Record / Upload My Own Voice */}
      <section className="fs-glass space-y-5 rounded-2xl border-fuchsia-500/25 p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-extrabold text-white">1. Give Us Your Voice (Record or Upload Sample)</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Read the 3 sentences below into your microphone (10–15 seconds), or upload a voice recording from your phone.
            </p>
          </div>
          {masterVoiceUrl && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              My Voice Saved (48kHz WAV)
            </span>
          )}
        </div>

        {/* Calibration Script Box */}
        <div className="rounded-xl border border-violet-500/30 bg-zinc-950/85 p-4">
          <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-violet-300">Read This Aloud</div>
          <p className="text-sm font-medium leading-relaxed text-zinc-100">&ldquo;{CALIBRATION_SCRIPT}&rdquo;</p>
        </div>

        {/* Controls + Live Mic Meter */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={savingVoice}
            onClick={() => void handleToggleRecord()}
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-xs font-extrabold text-white shadow-lg transition ${
              recording
                ? "animate-pulse bg-red-600 shadow-red-600/30"
                : "bg-gradient-to-r from-violet-600 to-fuchsia-600 shadow-violet-600/30 hover:brightness-110"
            }`}
          >
            {recording ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-4 w-4" />}
            {recording ? `Stop Recording (${recSeconds}s)` : savingVoice ? "Cleaning Audio…" : "Record My Voice"}
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-zinc-900 px-4 py-3 text-xs font-bold text-zinc-200 transition hover:border-violet-400 hover:text-white">
            <Upload className="h-4 w-4 text-violet-400" />
            Upload Voice Memo (MP3 / WAV / M4A)
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => void handleUploadMaster(e.target.files?.[0] || null)}
            />
          </label>

          {recording && (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2">
              <span className="text-[11px] font-bold text-red-300">Mic Level</span>
              <div className="h-2.5 w-28 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-red-500 transition-all duration-75"
                  style={{ width: `${micLevel}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Saved Master Voice Playback Bar */}
        {masterVoiceUrl && (
          <div className="flex flex-col gap-3 rounded-xl border border-emerald-500/30 bg-zinc-950/90 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex-1 space-y-1.5">
              <div className="text-xs font-bold text-emerald-300">Your Saved Master Voice Sample</div>
              <audio controls src={masterVoiceUrl} className="h-9 w-full max-w-md" />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <a
                href={masterVoiceUrl}
                download="my-voice-master.wav"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-200 hover:border-violet-400"
              >
                <Download className="h-3.5 w-3.5" />
                Download WAV
              </a>
              <button
                type="button"
                onClick={() => {
                  onSelectVoice("my-voice");
                  onNotify('Selected "My Own Voice" for Studio & Autopilot!');
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  activeVoice === "my-voice"
                    ? "bg-emerald-500 text-zinc-950"
                    : "bg-violet-600 text-white hover:brightness-110"
                }`}
              >
                {activeVoice === "my-voice" ? "Active ✓" : "Use My Voice"}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: 8 Pre-Downloaded Free No-Copyright Voices */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-white">2. Free Downloadable AI Reader Voices (8 Voices · Zero Copyright)</h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            All 8 voices are pre-generated as broadcast-loud `48kHz` WAV audio — click Play on any card, scrub the audio
            player, or click Download `.wav` to save them.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {freeVoices.map((v) => {
            const wavUrl = getStaticVoiceSampleUrl(v.id) || "";
            const isPlaying = playingVoiceId === v.id;
            const isSelected = activeVoice === v.id;
            return (
              <div
                key={v.id}
                className={`fs-glass flex flex-col justify-between gap-3 rounded-2xl p-4 transition ${
                  isSelected ? "border-violet-500/70 ring-1 ring-violet-500/40" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white">{v.name}</span>
                      <span className="rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-bold text-violet-200">
                        {v.badge}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-400">{v.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTestVoice(v.id, v.sampleLine)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      isPlaying
                        ? "bg-fuchsia-600 text-white"
                        : "border border-white/15 bg-zinc-950 text-violet-200 hover:border-violet-400"
                    }`}
                  >
                    {isPlaying ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3 fill-current" />}
                    {isPlaying ? "Stop" : "Test"}
                  </button>
                </div>

                {/* Native guaranteed audible HTML5 audio player + Download + Select */}
                <audio controls preload="none" src={wavUrl} className="h-9 w-full" />

                <div className="flex items-center justify-between gap-2 pt-1">
                  <a
                    href={wavUrl}
                    download={`${v.id}.wav`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-violet-400 hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .wav
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectVoice(v.id);
                      onNotify(`Set "${v.name}" as your active narrator!`);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                      isSelected
                        ? "bg-emerald-500 text-zinc-950"
                        : "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white hover:brightness-110"
                    }`}
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    {isSelected ? "Active Narrator ✓" : "Use This Voice"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
