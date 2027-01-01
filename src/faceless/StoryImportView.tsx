import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clapperboard,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Music,
  Play,
  Rocket,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { apiJson, apiUrl, pollJobUntilDone, type AutopilotJob } from "../lib/autopilot";
import { musicEngine, voiceEngine } from "./audioEngine";
import {
  ART_STYLES,
  CAPTION_STYLES,
  COLOR_GRADES,
  MUSIC_TRACKS,
  USER_DEFAULT_HASHTAGS,
  VOICE_PERSONAS,
  getStaticVoiceSampleUrl,
} from "./data";
import {
  STORY_CATEGORY_PRESETS,
  recommendPartCount,
  splitStoryIntoParts,
  type SplitStoryPart,
} from "./storySplitter";
import type { ArtStyleId, CaptionStyleId, ColorGradeId, MusicTrackId, VoicePersonaId } from "./types";

interface QueuedCustomPart {
  title: string;
  niche: string;
  partNumber: number;
  totalParts: number;
}

interface Props {
  onImportPartsToStudio: (payload: {
    seriesTitle: string;
    niche: string;
    artStyle: ArtStyleId;
    captionStyle: CaptionStyleId;
    colorGrade: ColorGradeId;
    voicePersona: VoicePersonaId;
    musicTrack: MusicTrackId;
    hashtags: string;
    parts: SplitStoryPart[];
  }) => void;
  onNotify: (msg: string) => void;
}

const SAMPLE_SCARY_STORY = `Last winter, my grandfather left me the keys to his old stone house on the edge of a dark pine forest. He had only one strict rule written on a folded yellow letter: never open the basement door after midnight, no matter whose voice calls your name from downstairs.

On my third night inside the house, a freezing blizzard knocked out every streetlight in town. Around twelve fifteen AM, the wooden floorboards beneath my bedroom began to creak with slow, heavy footsteps. I grabbed a brass flashlight and walked quietly down the narrow hallway toward the top of the basement stairs.

At the bottom of the dark staircase, the iron deadbolt rattled three times from the inside. Then a soft, familiar voice whispered my childhood nickname right through the keyhole, begging me to turn the lock because it was freezing down there. My fingers were shaking on the cold metal handle when my phone suddenly buzzed with a text message from my uncle.

The message contained an old black-and-white photograph of the house's original blueprints from 1924. Underneath the basement floor, the architects had sealed off an abandoned mine tunnel that stretched two miles under the mountain. I dropped the flashlight, backed away from the door, and watched a thin shadow slide silently beneath the wooden gap toward my shoes.

I ran straight out into the falling snow without even grabbing my coat and drove ten miles to the nearest police station. When officers returned to the stone house at sunrise, the iron deadbolt was unlocked from the inside and the basement was completely empty—except for muddy boot prints leading back up the stairs into my bedroom closet.`;

export default function StoryImportView({ onImportPartsToStudio, onNotify }: Props) {
  const [categoryId, setCategoryId] = useState("scary");
  const preset = useMemo(
    () => STORY_CATEGORY_PRESETS.find((c) => c.id === categoryId) || STORY_CATEGORY_PRESETS[0],
    [categoryId],
  );

  const [storyTitle, setStoryTitle] = useState("");
  const [rawText, setRawText] = useState("");
  const [requestedParts, setRequestedParts] = useState<number | "auto">("auto");
  const [addCliffhangerCta, setAddCliffhangerCta] = useState(true);

  const [artStyle, setArtStyle] = useState<ArtStyleId>(preset.artStyle);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyleId>(preset.captionStyle);
  const [colorGrade, setColorGrade] = useState<ColorGradeId>(preset.colorGrade);
  const [voicePersona, setVoicePersona] = useState<VoicePersonaId>(preset.voicePersona);
  const [musicTrack, setMusicTrack] = useState<MusicTrackId>(preset.musicTrack);
  const [hashtags, setHashtags] = useState(`${USER_DEFAULT_HASHTAGS} ${preset.tags.join(" ")}`);

  // Editable overrides for scene text & scene visual search keywords
  const [editedParts, setEditedParts] = useState<SplitStoryPart[]>([]);
  const [activeJob, setActiveJob] = useState<AutopilotJob | null>(null);
  const [busyMode, setBusyMode] = useState<string | null>(null);
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState("");
  const [serverQueue, setServerQueue] = useState<QueuedCustomPart[]>([]);
  const [voiceTesting, setVoiceTesting] = useState(false);
  const [musicTesting, setMusicTesting] = useState(false);

  const selectCategory = (id: string) => {
    setCategoryId(id);
    const p = STORY_CATEGORY_PRESETS.find((c) => c.id === id);
    if (p) {
      setArtStyle(p.artStyle);
      setCaptionStyle(p.captionStyle);
      setColorGrade(p.colorGrade);
      setVoicePersona(p.voicePersona);
      setMusicTrack(p.musicTrack);
      setHashtags(`${USER_DEFAULT_HASHTAGS} ${p.tags.join(" ")}`);
    }
  };

  const generatedParts = useMemo(
    () =>
      splitStoryIntoParts({
        rawText,
        title: storyTitle,
        requestedParts,
        categoryPreset: preset,
        addCliffhangerCta,
      }),
    [rawText, storyTitle, requestedParts, preset, addCliffhangerCta],
  );

  useEffect(() => {
    setEditedParts(generatedParts);
  }, [generatedParts]);

  const loadQueueStatus = useCallback(async () => {
    try {
      const data = await apiJson<{
        history?: { customQueue?: QueuedCustomPart[] };
        activeJob?: AutopilotJob | null;
      }>("/api/faceless/state");
      setServerQueue(data.history?.customQueue || []);
      if (data.activeJob?.status === "running") {
        setActiveJob(data.activeJob);
      }
    } catch {
      /* offline preview mode */
    }
  }, []);

  useEffect(() => {
    void loadQueueStatus();
    return () => {
      voiceEngine.stop();
      musicEngine.stop();
    };
  }, [loadQueueStatus]);

  const charCount = rawText.trim().length;
  const wordCount = rawText.trim() ? rawText.trim().split(/\s+/).length : 0;
  const recommendedCount = recommendPartCount(rawText);

  const updatePartScene = (partIdx: number, sceneIdx: number, nextText: string) => {
    setEditedParts((prev) =>
      prev.map((part, pIdx) => {
        if (pIdx !== partIdx) return part;
        const scenes = [...part.scenes] as [string, string, string, string];
        scenes[sceneIdx] = nextText;
        return { ...part, scenes };
      }),
    );
  };

  const updatePartVisual = (partIdx: number, sceneIdx: number, nextQuery: string) => {
    setEditedParts((prev) =>
      prev.map((part, pIdx) => {
        if (pIdx !== partIdx) return part;
        const queries = [...part.sceneVisualQueries] as [string, string, string, string];
        queries[sceneIdx] = nextQuery;
        return { ...part, sceneVisualQueries: queries };
      }),
    );
  };

  const handleOpenInStudio = () => {
    if (!editedParts.length) {
      onNotify("Paste your story text first!");
      return;
    }
    onImportPartsToStudio({
      seriesTitle: storyTitle.trim() || editedParts[0].title.replace(/\s*\(Part.*\)$/i, ""),
      niche: preset.niche,
      artStyle,
      captionStyle,
      colorGrade,
      voicePersona,
      musicTrack,
      hashtags,
      parts: editedParts,
    });
  };

  const handleServerAction = async (mode: "preview_first" | "schedule" | "publish_first" | "publish_all") => {
    if (!editedParts.length) {
      onNotify("Paste your story text first!");
      return;
    }
    voiceEngine.stop();
    musicEngine.stop();
    setBusyMode(mode);
    try {
      const payload = {
        mode,
        niche: preset.niche,
        artStyle,
        captionStyle,
        colorGrade,
        voicePersona,
        musicTrack,
        customHashtags: hashtags,
        parts: editedParts.map((p) => ({
          title: p.title,
          niche: preset.niche,
          partNumber: p.partNumber,
          totalParts: p.totalParts,
          artStyle,
          captionStyle,
          colorGrade,
          voicePersona,
          musicTrack,
          scenes: p.scenes,
          sceneVisuals: p.sceneVisualQueries.map((q) => (q.startsWith("local:") || q.startsWith("query:") ? q : `query:${q}`)),
        })),
      };

      const res = await apiJson<{
        ok: boolean;
        jobId?: string;
        job?: AutopilotJob;
        queuedCount?: number;
        queuedRemaining?: number;
        totalParts?: number;
      }>("/api/faceless/custom-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      await loadQueueStatus();

      if (mode === "schedule") {
        onNotify(`Scheduled all ${res.queuedCount || editedParts.length} parts in exact order on your 24/7 Autopilot!`);
        setBusyMode(null);
        return;
      }

      if (res.jobId) {
        if (res.job) setActiveJob(res.job);
        if (mode === "publish_first") {
          onNotify(
            `Rendering & publishing Part 1 now — Parts 2–${editedParts.length} are queued in order on 24/7 Autopilot!`,
          );
        } else if (mode === "publish_all") {
          onNotify(`Publishing all ${editedParts.length} parts back-to-back on your local server ($0 credits)!`);
        }
        const finished = await pollJobUntilDone(res.jobId, (j) => setActiveJob(j), 1400);
        await loadQueueStatus();
        if (finished.status === "done" && finished.result?.exportUrl) {
          setPreviewVideoUrl(apiUrl(finished.result.exportUrl));
          setPreviewTitle(finished.result.title || editedParts[0].title);
          onNotify(
            mode === "preview_first"
              ? `Part 1 test video rendered & passed QA! Watch it below.`
              : `Part 1 published to YouTube Shorts & TikTok!`,
          );
        } else if (finished.error) {
          onNotify(finished.error);
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not connect to local Vividly Vibe server.");
    } finally {
      setBusyMode(null);
    }
  };

  const handleClearQueue = async () => {
    try {
      await apiJson("/api/faceless/custom-queue/clear", { method: "POST" });
      setServerQueue([]);
      onNotify("Cleared pending custom story queue.");
    } catch {
      onNotify("Could not clear server queue.");
    }
  };

  const selectedVoiceObj = VOICE_PERSONAS.find((v) => v.id === voicePersona) || VOICE_PERSONAS[0];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header Banner */}
      <div className="fs-glass flex flex-col justify-between gap-4 rounded-2xl border-violet-500/30 p-6 md:flex-row md:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-fuchsia-500/35 bg-fuchsia-500/15 px-3 py-1 text-[11px] font-bold text-fuchsia-200">
            <BookOpen className="h-3.5 w-3.5" />
            <span>Custom Story → Multi-Part Auto-Series · $0 AI Credits</span>
          </div>
          <h1 className="mt-2 text-2xl font-black text-white sm:text-3xl">Paste Any Story → Auto-Split Into 2–15 Videos</h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-400">
            Paste any terrifying story, mythology, history, war, heist, or children&apos;s bedtime story below. The studio automatically
            splits your text into sequential <strong className="text-zinc-200">Part 1, Part 2, Part 3…</strong> episodes, matches every
            scene&apos;s background image to what is being spoken, adds voiceover + music + captions, and publishes or schedules every part to YouTube Shorts &amp; TikTok.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCategoryId("scary");
            selectCategory("scary");
            setStoryTitle("The Basement Door After Midnight");
            setRawText(SAMPLE_SCARY_STORY);
            setRequestedParts(5);
            onNotify("Loaded a sample 5-part terrifying story! Scroll down to inspect all 5 parts.");
          }}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-violet-500/40 bg-violet-500/15 px-4 py-2.5 text-xs font-bold text-violet-100 transition hover:bg-violet-500/25"
        >
          <Sparkles className="h-4 w-4 text-fuchsia-300" />
          Load Sample 5-Part Story
        </button>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Paste Story & Settings */}
        <div className="space-y-5 lg:col-span-7">
          {/* Step 1: Category & Story Text Box */}
          <div className="fs-glass space-y-4 rounded-2xl p-5">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-violet-300">1. Choose Story Style / Topic</span>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {STORY_CATEGORY_PRESETS.map((c) => {
                  const active = c.id === categoryId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => selectCategory(c.id)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                        active
                          ? "border-violet-400 bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow"
                          : "border-white/10 bg-zinc-900 text-zinc-300 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Story Title (Optional — auto-titled if blank)
                </span>
                <input
                  type="text"
                  value={storyTitle}
                  onChange={(e) => setStoryTitle(e.target.value)}
                  placeholder="e.g. The Whispering Forest, The Last Battle of Troy, The Little Bear's Star…"
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-500"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  How Many Videos?
                </span>
                <select
                  value={String(requestedParts)}
                  onChange={(e) => setRequestedParts(e.target.value === "auto" ? "auto" : Number(e.target.value))}
                  className="w-full rounded-xl border border-violet-500/40 bg-zinc-950 px-3 py-2.5 text-xs font-bold text-white outline-none focus:border-violet-400"
                >
                  <option value="auto">Auto ({recommendedCount} {recommendedCount === 1 ? "video" : "videos"})</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15].map((n) => (
                    <option key={n} value={String(n)}>
                      Split into {n} {n === 1 ? "Video" : "Videos (Part 1–" + n + ")"}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-white">
                  2. Paste Your Full Story Text Here
                </span>
                <span className="text-[11px] font-mono text-violet-300">
                  {charCount.toLocaleString()} chars · {wordCount.toLocaleString()} words →{" "}
                  <strong className="text-emerald-300">{editedParts.length} {editedParts.length === 1 ? "video" : "videos"}</strong>
                </span>
              </div>
              <textarea
                rows={10}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste your entire story here — 500 characters, 1,000 characters, or 10,000 characters! Terrifying stories, mythology, history, war, true crime, or children's bedtime stories. We will automatically split it cleanly into Part 1, Part 2, Part 3... and match every scene's background to your exact words."
                className="w-full rounded-xl border border-violet-500/35 bg-zinc-950/90 p-4 text-sm leading-relaxed text-white placeholder-zinc-500 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-500/25"
              />
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={addCliffhangerCta}
                onChange={(e) => setAddCliffhangerCta(e.target.checked)}
                className="h-4 w-4 accent-violet-500"
              />
              <span>Add automatic follower cliffhanger hook at the end of every part (&quot;Follow right now for Part 2!&quot;)</span>
            </label>
          </div>

          {/* Step 2: Style, Narrator Voice, Music & Hashtags */}
          <div className="fs-glass space-y-4 rounded-2xl p-5">
            <span className="text-xs font-extrabold uppercase tracking-wider text-violet-300">
              3. Voice, Music, Captions &amp; Hashtags
            </span>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Visual Style</span>
                <select
                  value={artStyle}
                  onChange={(e) => setArtStyle(e.target.value as ArtStyleId)}
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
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
                  value={captionStyle}
                  onChange={(e) => setCaptionStyle(e.target.value as CaptionStyleId)}
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                >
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
                  value={colorGrade}
                  onChange={(e) => setColorGrade(e.target.value as ColorGradeId)}
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                >
                  {COLOR_GRADES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-200">
                    <Mic className="h-3.5 w-3.5 text-violet-400" />
                    Narrator Voice
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (voiceTesting) {
                        voiceEngine.stop();
                        setVoiceTesting(false);
                        return;
                      }
                      setVoiceTesting(true);
                      voiceEngine.setMuted(false);
                      voiceEngine.setVolume(1);
                      voiceEngine.speak(selectedVoiceObj.sampleLine, voicePersona, () => setVoiceTesting(false));
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-200 hover:bg-violet-500/25"
                  >
                    {voiceTesting ? <Square className="h-2.5 w-2.5 fill-current" /> : <Volume2 className="h-3 w-3" />}
                    {voiceTesting ? "Stop" : "Test"}
                  </button>
                </div>
                <select
                  value={voicePersona}
                  onChange={(e) => setVoicePersona(e.target.value as VoicePersonaId)}
                  className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-2 text-xs text-white"
                >
                  {VOICE_PERSONAS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} — {v.badge}
                    </option>
                  ))}
                </select>
                {getStaticVoiceSampleUrl(voicePersona) && (
                  <audio key={voicePersona} controls src={getStaticVoiceSampleUrl(voicePersona) || ""} className="mt-2 h-7 w-full" />
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-200">
                    <Music className="h-3.5 w-3.5 text-fuchsia-400" />
                    No-Copyright Music
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      musicEngine.unlock();
                      musicEngine.setMuted(false);
                      const started = musicEngine.togglePreview(musicTrack, () => setMusicTesting(false));
                      setMusicTesting(started);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-fuchsia-500/40 bg-fuchsia-500/15 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200 hover:bg-fuchsia-500/25"
                  >
                    {musicTesting ? <Square className="h-2.5 w-2.5 fill-current" /> : <Play className="h-2.5 w-2.5 fill-current" />}
                    {musicTesting ? "Stop" : "Test"}
                  </button>
                </div>
                <select
                  value={musicTrack}
                  onChange={(e) => setMusicTrack(e.target.value as MusicTrackId)}
                  className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-2 text-xs text-white"
                >
                  {MUSIC_TRACKS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.genre} · {m.bpm} BPM)
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-[11px] text-zinc-400">
                  Auto-ducks cleanly beneath the narrator voice + cinematic swoosh SFX between every scene.
                </p>
              </div>
            </div>

            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Locked Hashtags (YouTube Shorts + TikTok)
              </span>
              <input
                type="text"
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-violet-200 outline-none focus:border-violet-500"
              />
            </label>
          </div>
        </div>

        {/* Right: One-Click Actions, Live QA Preview & Queued Parts */}
        <div className="space-y-5 lg:col-span-5">
          <div className="fs-glass space-y-3 rounded-2xl border-emerald-500/25 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-white">4. Create, Schedule &amp; Publish Your Series</h2>
              <span className="rounded-full bg-violet-500/20 px-2.5 py-0.5 text-[11px] font-bold text-violet-200">
                {editedParts.length} {editedParts.length === 1 ? "Part" : "Parts"} Ready
              </span>
            </div>

            <button
              type="button"
              disabled={!editedParts.length || busyMode !== null}
              onClick={() => void handleServerAction("publish_first")}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-3 text-xs font-extrabold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110 disabled:opacity-45"
            >
              {busyMode === "publish_first" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
              <span>
                Publish Part 1 Now + Auto-Schedule{" "}
                {editedParts.length > 1 ? `Parts 2–${editedParts.length}` : "Series"}
              </span>
            </button>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={!editedParts.length || busyMode !== null}
                onClick={() => void handleServerAction("schedule")}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-45"
              >
                {busyMode === "schedule" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="h-3.5 w-3.5" />}
                Schedule All {editedParts.length || ""} Parts
              </button>

              <button
                type="button"
                disabled={!editedParts.length || busyMode !== null}
                onClick={() => void handleServerAction("publish_all")}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/15 px-3 py-2.5 text-xs font-bold text-fuchsia-200 transition hover:bg-fuchsia-500/25 disabled:opacity-45"
              >
                {busyMode === "publish_all" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Publish All Parts Now
              </button>

              <button
                type="button"
                disabled={!editedParts.length || busyMode !== null}
                onClick={() => void handleServerAction("preview_first")}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-zinc-900 px-3 py-2.5 text-xs font-bold text-zinc-100 transition hover:border-violet-400 disabled:opacity-45"
              >
                {busyMode === "preview_first" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Film className="h-3.5 w-3.5" />}
                Render Part 1 Test (No Post)
              </button>

              <button
                type="button"
                disabled={!editedParts.length}
                onClick={handleOpenInStudio}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-zinc-900 px-3 py-2.5 text-xs font-bold text-zinc-100 transition hover:border-violet-400 disabled:opacity-45"
              >
                <Clapperboard className="h-3.5 w-3.5" />
                Open All in Studio Editor
              </button>
            </div>

            {activeJob && activeJob.status === "running" && (
              <div className="rounded-xl border border-violet-500/35 bg-violet-500/10 p-3">
                <div className="flex items-center justify-between text-[11px] font-bold text-violet-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {activeJob.stage}
                  </span>
                  <span>{Math.round((activeJob.progress || 0) * 100)}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
                  <div
                    className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all"
                    style={{ width: `${Math.max(5, Math.round((activeJob.progress || 0) * 100))}%` }}
                  />
                </div>
              </div>
            )}

            {previewVideoUrl && (
              <div className="rounded-xl border border-emerald-500/30 bg-zinc-950 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    QA-Verified Render: {previewTitle}
                  </span>
                </div>
                <video
                  key={previewVideoUrl}
                  src={previewVideoUrl}
                  controls
                  className="mx-auto max-h-[380px] rounded-xl border border-white/10"
                />
              </div>
            )}
          </div>

          {/* Pending 24/7 Custom Story Queue */}
          <div className="fs-glass rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-violet-400" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                  24/7 Custom Story Queue ({serverQueue.length} waiting)
                </h3>
              </div>
              {serverQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearQueue()}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] font-bold text-red-300 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>
            {serverQueue.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-400">
                No custom story parts queued yet. When you schedule parts here, your 24/7 Autopilot automatically publishes them{" "}
                <strong className="text-zinc-200">first in exact order (Part 1 → Part 2 → Part 3…)</strong> across your daily YouTube Shorts &amp; TikTok slots.
              </p>
            ) : (
              <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
                {serverQueue.map((item, idx) => (
                  <div
                    key={`${item.title}-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-900/70 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-white">{item.title}</div>
                      <div className="text-[11px] text-zinc-400">
                        {item.niche} · Part {item.partNumber} of {item.totalParts}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-violet-500/35 bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-200">
                      #{idx + 1} Next
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Split Preview Cards — Every Part + Every Scene's Text & Matched Background Keywords */}
      {editedParts.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-black text-white">
                Split Preview — {editedParts.length} {editedParts.length === 1 ? "Episode" : "Sequential Episodes"} Ready
              </h2>
              <p className="text-xs text-zinc-400">
                Every scene automatically extracts visual keywords from your text so the background image matches what is spoken. You can edit any line or visual search tag below.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {editedParts.map((part, pIdx) => (
              <div key={part.partNumber} className="fs-glass space-y-3 rounded-2xl p-4">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                  <div className="min-w-0">
                    <span className="inline-block rounded-full bg-violet-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-violet-200">
                      {part.totalParts > 1
                        ? part.partNumber === part.totalParts
                          ? `Part ${part.partNumber} · Finale`
                          : `Part ${part.partNumber} of ${part.totalParts}`
                        : "Standalone Episode"}
                    </span>
                    <h3 className="mt-1 truncate text-sm font-extrabold text-white">{part.title}</h3>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {part.scenes.map((sceneText, sIdx) => (
                    <div key={sIdx} className="rounded-xl border border-white/10 bg-zinc-950/75 p-2.5">
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Scene {sIdx + 1} Narration
                        </span>
                        <label className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                          <ImageIcon className="h-3 w-3 shrink-0" />
                          <span>BG:</span>
                          <input
                            type="text"
                            value={part.sceneVisualQueries[sIdx]}
                            onChange={(e) => updatePartVisual(pIdx, sIdx, e.target.value)}
                            className="w-36 bg-transparent text-[10px] font-bold text-emerald-100 outline-none"
                            aria-label={`Part ${part.partNumber} Scene ${sIdx + 1} visual keywords`}
                          />
                        </label>
                      </div>
                      <textarea
                        rows={2}
                        value={sceneText}
                        onChange={(e) => updatePartScene(pIdx, sIdx, e.target.value)}
                        className="w-full resize-none bg-transparent text-xs leading-relaxed text-zinc-100 outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
