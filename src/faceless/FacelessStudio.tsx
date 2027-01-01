import { useEffect, useState } from "react";
import { BookOpen, Calendar, Clapperboard, Home, Menu, Mic, Plus, Sparkles, Wand2, X, Zap } from "lucide-react";
import "./faceless.css";
import { apiJson } from "../lib/autopilot";
import ConnectAccountModal from "./ConnectAccountModal";
import CreateWizardView from "./CreateWizardView";
import FacelessAutopilotView from "./FacelessAutopilotView";
import HomeView from "./HomeView";
import ScheduleView from "./ScheduleView";
import StoryImportView from "./StoryImportView";
import StudioView from "./StudioView";
import VoiceLabView from "./VoiceLabView";
import type { SplitStoryPart } from "./storySplitter";
import { generateMultiPartScripts, generateScriptForNiche, loadFacelessState, saveFacelessState } from "./data";
import type { Episode, FacelessState, FacelessView, Series, SocialPlatformId, VoicePersonaId } from "./types";

interface Props {
  onNotify?: (msg: string) => void;
}

export default function FacelessStudio({ onNotify }: Props) {
  const [state, setState] = useState<FacelessState>(() => loadFacelessState());
  const [activeView, setActiveView] = useState<FacelessView>("home");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wizardSeed, setWizardSeed] = useState<{ niche: string; customTopic: string }>({
    niche: "Mythology",
    customTopic: "",
  });
  const [autoPlaySignal, setAutoPlaySignal] = useState(0);
  const [connectModalPlatform, setConnectModalPlatform] = useState<SocialPlatformId | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    saveFacelessState(state);
  }, [state]);

  const notify = (msg: string) => {
    setToast(msg);
    onNotify?.(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(t);
  }, [toast]);

  const openWizard = (niche = "Mythology", customTopic = "") => {
    setWizardSeed({ niche, customTopic });
    setActiveView("create");
    setMobileMenuOpen(false);
  };

  const openEpisodeAndPlay = (episodeId: string) => {
    const ep = state.episodes.find((e) => e.id === episodeId);
    if (!ep) return;
    setState((prev) => ({
      ...prev,
      selectedSeriesId: ep.seriesId,
      selectedEpisodeId: ep.id,
    }));
    setActiveView("studio");
    setMobileMenuOpen(false);
    setAutoPlaySignal((n) => n + 1);
  };

  const openEpisodeInStudio = (episodeId: string) => {
    const ep = state.episodes.find((e) => e.id === episodeId);
    if (!ep) return;
    setState((prev) => ({
      ...prev,
      selectedSeriesId: ep.seriesId,
      selectedEpisodeId: ep.id,
    }));
    setActiveView("studio");
    setMobileMenuOpen(false);
  };

  const handleLaunchSeries = (payload: Omit<Series, "id" | "active" | "createdAt">) => {
    const now = new Date().toISOString();
    const seriesId = `ser-${Date.now().toString(36)}`;
    const newSeries: Series = {
      ...payload,
      id: seriesId,
      active: true,
      createdAt: now,
    };
    const isMultiPart = payload.duration === "Auto 3-Part Series (Part 1, 2, 3)";
    const createdEpisodes: Episode[] = isMultiPart
      ? generateMultiPartScripts(payload.niche, payload.customTopic, 3).map((part, idx) => ({
          id: `ep-${Date.now().toString(36)}-p${part.partNumber}`,
          seriesId,
          number: idx + 1,
          partNumber: part.partNumber,
          totalParts: part.totalParts,
          title: part.title,
          hook: part.hook,
          artStyle: payload.artStyle,
          captionStyle: payload.captionStyle,
          colorGrade: payload.colorGrade,
          voicePersona: payload.voicePersona,
          musicTrack: payload.musicTrack,
          scenes: part.scenes,
          postCaption: part.postCaption,
          hashtags: part.hashtags,
          status: payload.publishMode === "autopilot" ? "Scheduled" : "Ready",
          scheduledFor: `Part ${part.partNumber} · ${payload.publishTime}`,
          createdAt: now,
          seed: Math.floor(Math.random() * 9000) + 100 + idx * 33,
        }))
      : (() => {
          const script = generateScriptForNiche(payload.niche, payload.customTopic, Math.floor(Math.random() * 5));
          return [
            {
              id: `ep-${Date.now().toString(36)}`,
              seriesId,
              number: 1,
              title: script.title,
              hook: script.hook,
              artStyle: payload.artStyle,
              captionStyle: payload.captionStyle,
              colorGrade: payload.colorGrade,
              voicePersona: payload.voicePersona,
              musicTrack: payload.musicTrack,
              scenes: script.scenes,
              postCaption: script.postCaption,
              hashtags: script.hashtags,
              status: payload.publishMode === "autopilot" ? "Scheduled" : "Ready",
              scheduledFor: `Today · ${payload.publishTime}`,
              createdAt: now,
              seed: Math.floor(Math.random() * 9000) + 100,
            },
          ];
        })();

    setState((prev) => ({
      ...prev,
      series: [newSeries, ...prev.series],
      episodes: [...createdEpisodes, ...prev.episodes],
      selectedSeriesId: seriesId,
      selectedEpisodeId: createdEpisodes[0].id,
    }));
    setActiveView("studio");
    setAutoPlaySignal((n) => n + 1);
    notify(
      isMultiPart
        ? `Launched "${newSeries.title}" with Part 1, Part 2 & Part 3 ready!`
        : `Launched "${newSeries.title}" and generated Episode #1!`,
    );
  };

  const handleGenerateEpisode = (seriesId: string) => {
    const parent = state.series.find((s) => s.id === seriesId);
    if (!parent) return;
    const existing = state.episodes.filter((e) => e.seriesId === seriesId);
    const nextNum = existing.length + 1;
    const script = generateScriptForNiche(parent.niche, parent.customTopic, nextNum);
    const epId = `ep-${Date.now().toString(36)}`;
    const newEp: Episode = {
      id: epId,
      seriesId,
      number: nextNum,
      title: script.title,
      hook: script.hook,
      artStyle: parent.artStyle,
      captionStyle: parent.captionStyle,
      colorGrade: parent.colorGrade,
      voicePersona: parent.voicePersona,
      musicTrack: parent.musicTrack,
      scenes: script.scenes,
      postCaption: script.postCaption,
      hashtags: script.hashtags,
      status: parent.publishMode === "autopilot" ? "Scheduled" : "Ready",
      scheduledFor: `Queued · ${parent.publishTime}`,
      createdAt: new Date().toISOString(),
      seed: Math.floor(Math.random() * 9000) + 100,
    };
    setState((prev) => ({
      ...prev,
      episodes: [newEp, ...prev.episodes],
      selectedEpisodeId: epId,
    }));
    notify(`Generated Episode #${nextNum} for "${parent.title}"!`);
  };

  const handleUpdateEpisode = (id: string, patch: Partial<Episode>) => {
    setState((prev) => ({
      ...prev,
      episodes: prev.episodes.map((ep) => (ep.id === id ? { ...ep, ...patch } : ep)),
    }));
  };

  const handleRegenerateScript = (episodeId: string) => {
    const ep = state.episodes.find((e) => e.id === episodeId);
    if (!ep) return;
    const parent = state.series.find((s) => s.id === ep.seriesId);
    const nextScript = generateScriptForNiche(parent?.niche || "Viral Stories", parent?.customTopic || "", Math.floor(Math.random() * 10) + ep.number);
    handleUpdateEpisode(episodeId, {
      title: nextScript.title,
      hook: nextScript.hook,
      scenes: nextScript.scenes,
      postCaption: nextScript.postCaption,
      hashtags: nextScript.hashtags,
      seed: Math.floor(Math.random() * 9000) + 100,
    });
    notify("Generated fresh 4-beat viral script!");
  };

  const handlePostNow = (episodeId: string) => {
    const nowLabel = `Posted · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    handleUpdateEpisode(episodeId, { status: "Posted", scheduledFor: nowLabel });
    notify("Episode marked as Posted and synced to your Schedule queue!");
  };

  const handleSaveAccount = (platform: SocialPlatformId, handle: string, connected: boolean) => {
    setState((prev) => ({
      ...prev,
      accounts: {
        ...prev.accounts,
        [platform]: {
          ...prev.accounts[platform],
          handle,
          connected,
          followers: connected ? "Connected · Auto-Post Active" : "Not connected",
        },
      },
    }));
    notify(connected ? `Connected ${state.accounts[platform].name} (${handle})` : `Disconnected ${state.accounts[platform].name}`);
  };

  const handleToggleSeriesActive = (seriesId: string) => {
    setState((prev) => ({
      ...prev,
      series: prev.series.map((s) => (s.id === seriesId ? { ...s, active: !s.active } : s)),
    }));
  };

  const handleDeleteSeries = (seriesId: string) => {
    if (state.series.length <= 1) return;
    const remainingSeries = state.series.filter((s) => s.id !== seriesId);
    const remainingEpisodes = state.episodes.filter((e) => e.seriesId !== seriesId);
    setState((prev) => ({
      ...prev,
      series: remainingSeries,
      episodes: remainingEpisodes,
      selectedSeriesId: prev.selectedSeriesId === seriesId ? remainingSeries[0].id : prev.selectedSeriesId,
      selectedEpisodeId:
        remainingEpisodes.some((e) => e.id === prev.selectedEpisodeId)
          ? prev.selectedEpisodeId
          : remainingEpisodes[0]?.id || "",
    }));
    notify("Series removed from automation.");
  };

  const handleImportCustomPartsToStudio = (payload: {
    seriesTitle: string;
    niche: string;
    artStyle: Series["artStyle"];
    captionStyle: Series["captionStyle"];
    colorGrade: Series["colorGrade"];
    voicePersona: Series["voicePersona"];
    musicTrack: Series["musicTrack"];
    hashtags: string;
    parts: SplitStoryPart[];
  }) => {
    const now = new Date().toISOString();
    const seriesId = `ser-custom-${Date.now().toString(36)}`;
    const newSeries: Series = {
      id: seriesId,
      title: payload.seriesTitle,
      niche: payload.niche,
      customTopic: payload.seriesTitle,
      duration: payload.parts.length > 1 ? "Auto 3-Part Series (Part 1, 2, 3)" : "30–40s",
      language: "English (US)",
      cadence: "6–10 Daily",
      artStyle: payload.artStyle,
      captionStyle: payload.captionStyle,
      colorGrade: payload.colorGrade,
      voicePersona: payload.voicePersona,
      musicTrack: payload.musicTrack,
      tiktokSoundUrl: "",
      platforms: ["tiktok", "youtube"],
      publishTime: "18:00",
      publishMode: "autopilot",
      active: true,
      createdAt: now,
    };

    const createdEpisodes: Episode[] = payload.parts.map((part, idx) => ({
      id: `ep-custom-${Date.now().toString(36)}-p${part.partNumber}`,
      seriesId,
      number: idx + 1,
      partNumber: part.partNumber,
      totalParts: part.totalParts,
      title: part.title,
      hook: part.hook,
      artStyle: payload.artStyle,
      captionStyle: payload.captionStyle,
      colorGrade: payload.colorGrade,
      voicePersona: payload.voicePersona,
      musicTrack: payload.musicTrack,
      scenes: part.scenes,
      postCaption: `${part.title} — ${part.partNumber < part.totalParts ? `Follow for Part ${part.partNumber + 1}!` : "Follow for our next story!"}`,
      hashtags: payload.hashtags,
      status: "Ready",
      scheduledFor: `Part ${part.partNumber} of ${part.totalParts}`,
      createdAt: now,
      seed: Math.floor(Math.random() * 9000) + 100 + idx * 37,
    }));

    setState((prev) => ({
      ...prev,
      series: [newSeries, ...prev.series],
      episodes: [...createdEpisodes, ...prev.episodes],
      selectedSeriesId: seriesId,
      selectedEpisodeId: createdEpisodes[0].id,
    }));
    setActiveView("studio");
    setAutoPlaySignal((n) => n + 1);
    notify(`Loaded all ${createdEpisodes.length} custom story parts into Studio & Videos!`);
  };

  const navItems: Array<{ id: FacelessView; label: string; icon: typeof Home }> = [
    { id: "home", label: "Home", icon: Home },
    { id: "story-import", label: "Paste Story", icon: BookOpen },
    { id: "create", label: "Create Series", icon: Wand2 },
    { id: "studio", label: "Studio & Videos", icon: Clapperboard },
    { id: "voices", label: "Voice Lab", icon: Mic },
    { id: "autopilot", label: "Autopilot", icon: Zap },
    { id: "schedule", label: "Schedule & Channels", icon: Calendar },
  ];

  const activeEpisode = state.episodes.find((e) => e.id === state.selectedEpisodeId) || state.episodes[0];
  const handleSelectVoiceFromLab = (voiceId: VoicePersonaId) => {
    if (activeEpisode) {
      handleUpdateEpisode(activeEpisode.id, { voicePersona: voiceId });
    }
    void apiJson("/api/faceless/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ voicePersona: voiceId }),
    }).catch(() => {});
  };

  const showcaseIds = ["ep-myth-1", "ep-scary-1", "ep-anime-1", "ep-history-1"];
  const showcaseEpisodes = showcaseIds
    .map((id) => state.episodes.find((e) => e.id === id))
    .filter((e): e is Episode => Boolean(e));
  const finalShowcase = showcaseEpisodes.length >= 4 ? showcaseEpisodes : state.episodes.slice(0, 4);

  return (
    <div className="fs-root relative w-full">
      {/* Sticky FacelessStudio Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#09090b]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveView("home")}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-600/30">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-sm font-black tracking-tight text-white">FacelessStudio</div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-violet-300">Auto-Pilot Reels</div>
            </div>
          </button>

          {/* Desktop 4 View Tabs */}
          <nav className="hidden items-center gap-1 rounded-xl border border-white/10 bg-zinc-900/75 p-1 md:flex" aria-label="FacelessStudio sections">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-gradient-to-r from-violet-600/90 to-fuchsia-600/90 text-white shadow"
                      : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right CTA + Mobile Menu Toggle */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openWizard("Mythology", "")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Series</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-zinc-900 p-2 text-zinc-300 md:hidden"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Collapsible Mobile Menu */}
        {mobileMenuOpen && (
          <div className="border-t border-white/10 bg-zinc-950 px-4 py-3 md:hidden">
            <div className="grid grid-cols-2 gap-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                      active
                        ? "border-violet-500 bg-violet-500/20 text-white"
                        : "border-white/10 bg-zinc-900 text-zinc-300"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Active View */}
      <div>
        {activeView === "home" && (
          <HomeView
            showcaseEpisodes={finalShowcase}
            onStartWizard={openWizard}
            onOpenAndPlayEpisode={openEpisodeAndPlay}
          />
        )}

        {activeView === "story-import" && (
          <StoryImportView
            onImportPartsToStudio={handleImportCustomPartsToStudio}
            onNotify={notify}
          />
        )}

        {activeView === "create" && (
          <CreateWizardView
            initialNiche={wizardSeed.niche}
            initialCustomTopic={wizardSeed.customTopic}
            accounts={state.accounts}
            onOpenConnectModal={(p) => setConnectModalPlatform(p)}
            onOpenVoiceLab={() => setActiveView("voices")}
            onOpenStoryImport={() => setActiveView("story-import")}
            onLaunchSeries={handleLaunchSeries}
          />
        )}

        {activeView === "voices" && (
          <VoiceLabView
            activeVoice={activeEpisode?.voicePersona || "deep-cinematic"}
            onSelectVoice={handleSelectVoiceFromLab}
            onNotify={notify}
          />
        )}

        {activeView === "studio" && (
          <StudioView
            series={state.series}
            episodes={state.episodes}
            selectedSeriesId={state.selectedSeriesId}
            selectedEpisodeId={state.selectedEpisodeId}
            autoPlaySignal={autoPlaySignal}
            onSelectSeries={(sid) => {
              const firstEp = state.episodes.find((e) => e.seriesId === sid);
              setState((prev) => ({
                ...prev,
                selectedSeriesId: sid,
                selectedEpisodeId: firstEp?.id || prev.selectedEpisodeId,
              }));
            }}
            onSelectEpisode={(eid) => setState((prev) => ({ ...prev, selectedEpisodeId: eid }))}
            onUpdateEpisode={handleUpdateEpisode}
            onGenerateEpisode={handleGenerateEpisode}
            onRegenerateScript={handleRegenerateScript}
            onPostNow={handlePostNow}
            onNotify={notify}
          />
        )}

        {activeView === "autopilot" && <FacelessAutopilotView onNotify={notify} />}

        {activeView === "schedule" && (
          <ScheduleView
            series={state.series}
            episodes={state.episodes}
            accounts={state.accounts}
            onOpenConnectModal={(p) => setConnectModalPlatform(p)}
            onToggleSeriesActive={handleToggleSeriesActive}
            onDeleteSeries={handleDeleteSeries}
            onOpenEpisodeInStudio={openEpisodeInStudio}
          />
        )}
      </div>

      {/* Connect Account Modal */}
      <ConnectAccountModal
        account={connectModalPlatform ? state.accounts[connectModalPlatform] : null}
        onClose={() => setConnectModalPlatform(null)}
        onSave={handleSaveAccount}
      />

      {/* Floating Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-violet-500/40 bg-zinc-950/95 px-4 py-2.5 text-xs font-semibold text-violet-100 shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );
}
