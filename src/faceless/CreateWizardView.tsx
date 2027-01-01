import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Link2,
  Mic,
  Music,
  Play,
  Rocket,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import {
  ART_STYLES,
  CAPTION_STYLES,
  LANGUAGES,
  MUSIC_TRACKS,
  NICHE_PRESETS,
  VOICE_PERSONAS,
  getStaticVoiceSampleUrl,
} from "./data";
import { getSceneImageUrl } from "./canvasRenderer";
import { musicEngine, voiceEngine } from "./audioEngine";
import type {
  ArtStyleId,
  CadenceOption,
  CaptionStyleId,
  ColorGradeId,
  DurationOption,
  MusicTrackId,
  PublishMode,
  Series,
  SocialAccount,
  SocialPlatformId,
  VoicePersonaId,
} from "./types";

interface Props {
  initialNiche: string;
  initialCustomTopic: string;
  accounts: Record<SocialPlatformId, SocialAccount>;
  onOpenConnectModal: (platform: SocialPlatformId) => void;
  onOpenVoiceLab?: () => void;
  onOpenStoryImport?: () => void;
  onLaunchSeries: (payload: Omit<Series, "id" | "active" | "createdAt">) => void;
}

export default function CreateWizardView({
  initialNiche,
  initialCustomTopic,
  accounts,
  onOpenConnectModal,
  onOpenVoiceLab,
  onOpenStoryImport,
  onLaunchSeries,
}: Props) {
  const matchedPreset = NICHE_PRESETS.find((n) => n.name.toLowerCase() === initialNiche.toLowerCase()) || NICHE_PRESETS[0];

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [formatType, setFormatType] = useState<"Storytelling" | "Top 5 Lists" | "How To Guides">("Storytelling");
  const [niche, setNiche] = useState(matchedPreset.name);
  const [seriesTitle, setSeriesTitle] = useState(
    initialCustomTopic.trim() ? `${initialCustomTopic.trim()} Series` : `${matchedPreset.name} Daily`,
  );
  const [customTopic, setCustomTopic] = useState(initialCustomTopic);
  const [duration, setDuration] = useState<DurationOption>("30–40s");
  const [language, setLanguage] = useState("English (US)");
  const [cadence, setCadence] = useState<CadenceOption>("Daily");

  const [artStyle, setArtStyle] = useState<ArtStyleId>(matchedPreset.defaultArt);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyleId>(matchedPreset.defaultCaption);
  const [colorGrade, setColorGrade] = useState<ColorGradeId>(matchedPreset.defaultGrade);
  const [voicePersona, setVoicePersona] = useState<VoicePersonaId>(matchedPreset.defaultVoice);
  const [musicTrack, setMusicTrack] = useState<MusicTrackId>(matchedPreset.defaultTrack);
  const [tiktokSoundUrl, setTiktokSoundUrl] = useState("");
  const [previewingTrack, setPreviewingTrack] = useState<MusicTrackId | null>(null);
  const [testingVoiceId, setTestingVoiceId] = useState<VoicePersonaId | null>(null);

  const [platforms, setPlatforms] = useState<SocialPlatformId[]>(() => {
    const initial: SocialPlatformId[] = [];
    if (accounts.tiktok.connected) initial.push("tiktok");
    if (accounts.youtube.connected) initial.push("youtube");
    if (accounts.instagram.connected) initial.push("instagram");
    return initial.length ? initial : ["tiktok", "youtube"];
  });
  const [publishTime, setPublishTime] = useState("18:00");
  const [publishMode, setPublishMode] = useState<PublishMode>("autopilot");

  useEffect(() => {
    const p = NICHE_PRESETS.find((n) => n.name.toLowerCase() === initialNiche.toLowerCase());
    if (p) {
      setNiche(p.name);
      setArtStyle(p.defaultArt);
      setCaptionStyle(p.defaultCaption);
      setColorGrade(p.defaultGrade);
      setVoicePersona(p.defaultVoice);
      setMusicTrack(p.defaultTrack);
      setSeriesTitle(initialCustomTopic.trim() ? `${initialCustomTopic.trim()} Series` : `${p.name} Daily`);
    }
    if (initialCustomTopic) setCustomTopic(initialCustomTopic);
  }, [initialNiche, initialCustomTopic]);

  useEffect(() => {
    return () => {
      musicEngine.stop();
      voiceEngine.stop();
    };
  }, []);

  const selectNiche = (name: string) => {
    setNiche(name);
    const p = NICHE_PRESETS.find((n) => n.name === name);
    if (p) {
      setArtStyle(p.defaultArt);
      setCaptionStyle(p.defaultCaption);
      setColorGrade(p.defaultGrade);
      setVoicePersona(p.defaultVoice);
      setMusicTrack(p.defaultTrack);
      if (!customTopic.trim()) setSeriesTitle(`${p.name} Daily`);
    }
  };

  const togglePlatform = (id: SocialPlatformId) => {
    setPlatforms((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  };

  const handleTestVoice = (id: VoicePersonaId) => {
    if (testingVoiceId === id) {
      voiceEngine.stop();
      setTestingVoiceId(null);
      return;
    }
    const persona = VOICE_PERSONAS.find((v) => v.id === id) || VOICE_PERSONAS[0];
    setTestingVoiceId(id);
    voiceEngine.setMuted(false);
    voiceEngine.setVolume(1.0);
    voiceEngine.speak(persona.sampleLine, id, () => setTestingVoiceId(null));
  };

  const handleToggleMusicPreview = (id: MusicTrackId) => {
    musicEngine.unlock();
    musicEngine.setMuted(false);
    const started = musicEngine.togglePreview(id, () => setPreviewingTrack(null));
    setPreviewingTrack(started ? id : null);
  };

  const handleLaunch = () => {
    musicEngine.stop();
    voiceEngine.stop();
    onLaunchSeries({
      title: seriesTitle.trim() || `${niche} Series`,
      niche,
      customTopic: customTopic.trim(),
      duration,
      language,
      cadence,
      artStyle,
      captionStyle,
      colorGrade,
      voicePersona,
      musicTrack,
      tiktokSoundUrl: tiktokSoundUrl.trim(),
      platforms: platforms.length ? platforms : ["tiktok", "youtube"],
      publishTime,
      publishMode,
    });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header & Stepper */}
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-violet-400">Series Builder Wizard</p>
          <h1 className="mt-1 text-2xl font-black text-white sm:text-3xl">Create New Auto-Pilot Series</h1>
        </div>
        <div className="flex items-center gap-2">
          {[
            { num: 1 as const, label: "Niche & Format" },
            { num: 2 as const, label: "Style & Audio" },
            { num: 3 as const, label: "Social & Launch" },
          ].map((s) => {
            const active = step === s.num;
            const done = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => setStep(s.num)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  active
                    ? "border-violet-500/60 bg-violet-500/15 text-white"
                    : done
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                      : "border-white/10 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                    active
                      ? "bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white"
                      : done
                        ? "bg-emerald-500 text-zinc-950"
                        : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {done ? <Check className="h-3 w-3" /> : s.num}
                </span>
                <span className="hidden sm:inline">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 1: Niche & Format */}
      {step === 1 && (
        <div className="fs-glass space-y-6 rounded-2xl p-6">
          {/* Prominent shortcut for pasting any full custom story -> auto-split into 2-15 videos */}
          {onOpenStoryImport && (
            <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-fuchsia-500/40 bg-gradient-to-r from-violet-600/20 via-fuchsia-600/15 to-zinc-900 p-4 sm:flex-row sm:items-center">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-fuchsia-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Have Your Own Full Story Text?</span>
                </div>
                <p className="mt-1 text-xs text-zinc-200">
                  Paste any terrifying story, mythology, history, war, or children&apos;s story and automatically split it into{" "}
                  <strong>2, 5, 6, or 10+ sequential videos</strong> with scene-matched backgrounds.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenStoryImport}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110"
              >
                <span>Open Paste Story Splitter</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Format Picker modeled after facelessreels.com */}
          <div>
            <h2 className="text-base font-bold text-white">1. Choose Video Format</h2>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { id: "Storytelling" as const, desc: "Classic hook-driven storytelling format" },
                { id: "Top 5 Lists" as const, desc: "Engaging countdown highlighting the best in any category" },
                { id: "How To Guides" as const, desc: "Step-by-step tutorials and educational shorts" },
              ].map((fmt) => {
                const selected = formatType === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setFormatType(fmt.id)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      selected
                        ? "border-violet-500 bg-violet-500/15 ring-1 ring-violet-500/40"
                        : "border-white/10 bg-zinc-900/60 hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-white">{fmt.id}</span>
                      {selected && <Check className="h-4 w-4 text-violet-400" />}
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">{fmt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <h2 className="text-base font-bold text-white">2. Choose Your Viral Niche</h2>
            <p className="mt-0.5 text-xs text-zinc-400">Select a proven faceless niche — presets automatically tune art style, voice, and music.</p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {NICHE_PRESETS.map((item) => {
                const selected = niche === item.name;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectNiche(item.name)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      selected
                        ? "border-violet-500 bg-violet-500/15 ring-1 ring-violet-500/40"
                        : "border-white/10 bg-zinc-900/60 hover:border-white/20 hover:bg-zinc-900"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white">{item.name}</span>
                      {selected && <Check className="h-4 w-4 text-violet-400" />}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">{item.tagline}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="fs-series-title" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Series Title
              </label>
              <input
                id="fs-series-title"
                type="text"
                value={seriesTitle}
                onChange={(e) => setSeriesTitle(e.target.value)}
                placeholder="e.g., Olympus Untold"
                className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label htmlFor="fs-custom-topic" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Optional Custom Topic
              </label>
              <input
                id="fs-custom-topic"
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="e.g., The Lost City of El Dorado"
                className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">Video Length / Multi-Part</span>
              <div className="grid grid-cols-1 gap-1.5">
                {(["Auto 3-Part Series (Part 1, 2, 3)", "30–40s", "60–70s"] as DurationOption[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setDuration(opt)}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      duration === opt
                        ? "border-violet-500 bg-violet-500/20 text-white"
                        : "border-white/10 bg-zinc-900 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="fs-language" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Script Language
              </label>
              <select
                id="fs-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">Auto-Post Cadence</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(["6–10 Daily", "Twice Daily", "Daily", "3x Weekly"] as CadenceOption[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setCadence(opt)}
                    className={`rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
                      cadence === opt
                        ? "border-violet-500 bg-violet-500/20 text-white"
                        : "border-white/10 bg-zinc-900 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110"
            >
              <span>Continue to Style &amp; Audio</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Style & Audio */}
      {step === 2 && (
        <div className="fs-glass space-y-7 rounded-2xl p-6">
          {/* Art Styles — 9:16 Portrait Visual Cards modeled after facelessreels.com */}
          <div>
            <h2 className="text-base font-bold text-white">Choose the Visual Style for Your Video</h2>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {ART_STYLES.map((style) => {
                const selected = artStyle === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => setArtStyle(style.id)}
                    className={`group relative overflow-hidden rounded-2xl border text-left transition ${
                      selected
                        ? "border-violet-500 ring-2 ring-violet-500/50"
                        : "border-white/10 hover:border-white/30"
                    }`}
                  >
                    <div className="relative aspect-[9/14] w-full overflow-hidden bg-zinc-950">
                      <img
                        src={getSceneImageUrl(style.id, 0)}
                        alt={style.name}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-transparent" />
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-bold text-violet-200 backdrop-blur-md">
                        {style.badge}
                      </span>
                      <div className="absolute inset-x-0 bottom-0 p-3">
                        <div className="text-sm font-extrabold text-white">{style.name}</div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-300">{style.subtitle}</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Caption Styles */}
          <div>
            <h2 className="text-base font-bold text-white">Caption Style</h2>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {CAPTION_STYLES.map((cap) => {
                const selected = captionStyle === cap.id;
                return (
                  <button
                    key={cap.id}
                    type="button"
                    onClick={() => setCaptionStyle(cap.id)}
                    className={`flex flex-col items-center justify-between gap-3 rounded-xl border p-4 transition ${
                      selected
                        ? "border-violet-500 bg-violet-500/15"
                        : "border-white/10 bg-zinc-900/70 hover:border-white/25"
                    }`}
                  >
                    <div className="flex h-12 w-full items-center justify-center rounded-lg bg-zinc-950/90 px-2">
                      <span className={`text-xs ${cap.previewClass}`}>{cap.sample}</span>
                    </div>
                    <span className="text-xs font-bold text-zinc-200">{cap.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* AI Narrator Voice */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mic className="h-4 w-4 text-violet-400" />
                <h2 className="text-base font-bold text-white">AI Narrator Voice Persona (8 Free Voices + My Own Voice)</h2>
              </div>
              {onOpenVoiceLab && (
                <button
                  type="button"
                  onClick={onOpenVoiceLab}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/15 px-3 py-1 text-xs font-bold text-fuchsia-200 hover:bg-fuchsia-500/25"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Open Voice Lab / Record My Voice
                </button>
              )}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {VOICE_PERSONAS.map((vp) => {
                const selected = voicePersona === vp.id;
                const wavUrl = getStaticVoiceSampleUrl(vp.id);
                return (
                  <div
                    key={vp.id}
                    onClick={() => setVoicePersona(vp.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && setVoicePersona(vp.id)}
                    className={`flex flex-col gap-2.5 rounded-xl border p-3.5 transition ${
                      selected
                        ? "border-violet-500 bg-violet-500/15"
                        : "border-white/10 bg-zinc-900/70 hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold text-white">{vp.name}</div>
                        <p className="text-xs text-zinc-400">{vp.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setVoicePersona(vp.id);
                          if (vp.id === "my-voice" && onOpenVoiceLab) {
                            onOpenVoiceLab();
                          } else {
                            handleTestVoice(vp.id);
                          }
                        }}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          testingVoiceId === vp.id
                            ? "border-fuchsia-400 bg-fuchsia-600 text-white"
                            : "border-white/15 bg-zinc-950 text-violet-200 hover:border-violet-400 hover:bg-violet-500/20"
                        }`}
                      >
                        {testingVoiceId === vp.id ? <Square className="h-3 w-3 fill-current" /> : <Volume2 className="h-3.5 w-3.5" />}
                        {vp.id === "my-voice" ? "Record" : testingVoiceId === vp.id ? "Stop" : "Test"}
                      </button>
                    </div>
                    {wavUrl && selected && (
                      <audio
                        controls
                        src={wavUrl}
                        onClick={(e) => e.stopPropagation()}
                        className="h-8 w-full"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 5 Built-in No-Copyright Music Tracks */}
          <div>
            <div className="flex items-center gap-2">
              <Music className="h-4 w-4 text-fuchsia-400" />
              <h2 className="text-base font-bold text-white">100% No-Copyright Background Soundtrack</h2>
            </div>
            <div className="mt-3 space-y-2">
              {MUSIC_TRACKS.map((track) => {
                const selected = musicTrack === track.id;
                const playing = previewingTrack === track.id;
                return (
                  <div
                    key={track.id}
                    onClick={() => setMusicTrack(track.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && setMusicTrack(track.id)}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition ${
                      selected
                        ? "border-violet-500 bg-violet-500/15"
                        : "border-white/10 bg-zinc-900/65 hover:border-white/25"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{track.name}</span>
                        <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                          {track.genre} · {track.bpm} BPM
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400">{track.mood}</p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMusicTrack(track.id);
                        handleToggleMusicPreview(track.id);
                      }}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                        playing
                          ? "bg-fuchsia-600 text-white"
                          : "border border-white/15 bg-zinc-950 text-zinc-200 hover:border-violet-400"
                      }`}
                    >
                      {playing ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3 fill-current" />}
                      {playing ? "Stop" : "Play"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional TikTok Sound URL */}
          <div>
            <label htmlFor="fs-tiktok-sound" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Optional TikTok Sound URL
            </label>
            <input
              id="fs-tiktok-sound"
              type="url"
              value={tiktokSoundUrl}
              onChange={(e) => setTiktokSoundUrl(e.target.value)}
              placeholder="https://www.tiktok.com/music/..."
              className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-violet-500"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <button
              type="button"
              onClick={() => {
                musicEngine.stop();
                setPreviewingTrack(null);
                setStep(3);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110"
            >
              <span>Continue to Social &amp; Launch</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Social & Launch */}
      {step === 3 && (
        <div className="fs-glass space-y-6 rounded-2xl p-6">
          <div>
            <h2 className="text-base font-bold text-white">Target Channels</h2>
            <p className="mt-0.5 text-xs text-zinc-400">Select where episodes auto-post and connect or edit account handles.</p>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
              {(["tiktok", "instagram", "youtube"] as SocialPlatformId[]).map((pid) => {
                const acc = accounts[pid];
                const enabled = platforms.includes(pid);
                return (
                  <div
                    key={pid}
                    className={`rounded-xl border p-4 transition ${
                      enabled ? "border-violet-500/60 bg-violet-500/10" : "border-white/10 bg-zinc-900/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-white">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => togglePlatform(pid)}
                          className="h-4 w-4 accent-violet-500"
                        />
                        {acc.name}
                      </label>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          acc.connected ? "bg-emerald-500/20 text-emerald-300" : "bg-zinc-800 text-zinc-400"
                        }`}
                      >
                        {acc.connected ? "Connected" : "Unlinked"}
                      </span>
                    </div>
                    <p className="mt-2 truncate text-xs text-zinc-400">
                      {acc.connected ? acc.handle : "Connect account to enable publishing"}
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenConnectModal(pid)}
                      className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-violet-400 hover:text-white"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {acc.connected ? "Edit Handle" : "Connect Account"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="fs-publish-time" className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Clock className="h-3.5 w-3.5 text-violet-400" />
                Daily Publish Time
              </label>
              <input
                id="fs-publish-time"
                type="time"
                value={publishTime}
                onChange={(e) => setPublishTime(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">Publishing Mode</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPublishMode("autopilot")}
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                    publishMode === "autopilot"
                      ? "border-violet-500 bg-violet-500/20 text-white"
                      : "border-white/10 bg-zinc-900 text-zinc-400"
                  }`}
                >
                  <div className="font-bold">Full Auto-Pilot</div>
                  <div className="text-[11px] opacity-75">Generate &amp; post daily</div>
                </button>
                <button
                  type="button"
                  onClick={() => setPublishMode("review")}
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                    publishMode === "review"
                      ? "border-violet-500 bg-violet-500/20 text-white"
                      : "border-white/10 bg-zinc-900 text-zinc-400"
                  }`}
                >
                  <div className="font-bold">Review First</div>
                  <div className="text-[11px] opacity-75">Approve before posting</div>
                </button>
              </div>
            </div>
          </div>

          {/* Summary Preview */}
          <div className="rounded-xl border border-violet-500/25 bg-gradient-to-br from-violet-950/40 via-zinc-900/90 to-fuchsia-950/30 p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-300">
              <Sparkles className="h-4 w-4" />
              Series Summary Preview
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div>
                <div className="text-zinc-400">Series</div>
                <div className="mt-0.5 font-bold text-white">{seriesTitle || niche}</div>
              </div>
              <div>
                <div className="text-zinc-400">Niche · Cadence</div>
                <div className="mt-0.5 font-bold text-white">
                  {niche} · {cadence}
                </div>
              </div>
              <div>
                <div className="text-zinc-400">Art · Voice</div>
                <div className="mt-0.5 font-bold text-white">
                  {ART_STYLES.find((a) => a.id === artStyle)?.name} · {VOICE_PERSONAS.find((v) => v.id === voicePersona)?.name}
                </div>
              </div>
              <div>
                <div className="text-zinc-400">Soundtrack · Time</div>
                <div className="mt-0.5 font-bold text-white">
                  {MUSIC_TRACKS.find((m) => m.id === musicTrack)?.name} · {publishTime}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <button
              type="button"
              onClick={handleLaunch}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-6 py-3 text-sm font-bold text-white shadow-xl shadow-violet-600/30 transition hover:brightness-110"
            >
              <Rocket className="h-4 w-4" />
              <span>Launch Series &amp; Generate Video</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
