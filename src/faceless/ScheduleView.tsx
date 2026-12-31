import { useMemo } from "react";
import {
  Calendar,
  CheckCircle2,
  Cpu,
  CreditCard,
  ExternalLink,
  Film,
  KeyRound,
  Link2,
  Pause,
  Play,
  Server,
  Sparkles,
  Trash2,
} from "lucide-react";
import { renderStaticPreviewDataUrl } from "./canvasRenderer";
import type { Episode, Series, SocialAccount, SocialPlatformId } from "./types";

interface Props {
  series: Series[];
  episodes: Episode[];
  accounts: Record<SocialPlatformId, SocialAccount>;
  onOpenConnectModal: (platform: SocialPlatformId) => void;
  onToggleSeriesActive: (seriesId: string) => void;
  onDeleteSeries: (seriesId: string) => void;
  onOpenEpisodeInStudio: (episodeId: string) => void;
}

export default function ScheduleView({
  series,
  episodes,
  accounts,
  onOpenConnectModal,
  onToggleSeriesActive,
  onDeleteSeries,
  onOpenEpisodeInStudio,
}: Props) {
  const thumbs = useMemo(() => {
    const map: Record<string, string> = {};
    episodes.forEach((ep) => {
      map[ep.id] = renderStaticPreviewDataUrl(ep);
    });
    return map;
  }, [episodes]);

  const statusClass = (st: Episode["status"]) =>
    st === "Posted"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : st === "Scheduled"
        ? "bg-violet-500/15 text-violet-300 border-violet-500/30"
        : "bg-amber-500/15 text-amber-300 border-amber-500/30";

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-violet-400">Automation Command Center</p>
        <h1 className="mt-1 text-2xl font-black text-white sm:text-3xl">Schedule &amp; Connected Channels</h1>
      </div>

      {/* Connected Accounts */}
      <section>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-zinc-400">Connected Social Accounts</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {(["tiktok", "instagram", "youtube"] as SocialPlatformId[]).map((pid) => {
            const acc = accounts[pid];
            return (
              <div key={pid} className="fs-glass flex flex-col justify-between rounded-2xl p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-base font-bold text-white">{acc.name}</div>
                    <div className="mt-1 text-xs font-medium text-violet-300">
                      {acc.connected ? acc.handle : "No handle linked"}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      acc.connected ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {acc.connected && <CheckCircle2 className="h-3 w-3" />}
                    {acc.connected ? "Connected" : "Offline"}
                  </span>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/5 pt-3.5">
                  <span className="text-xs text-zinc-400">{acc.followers}</span>
                  <button
                    type="button"
                    onClick={() => onOpenConnectModal(pid)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 transition hover:border-violet-400 hover:text-white"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    {acc.connected ? "Manage" : "Connect"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Series Automation Manager */}
      <section className="fs-glass rounded-2xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-white">Active Series Automation</h2>
            <p className="text-xs text-zinc-400">Pause, resume, or remove recurring auto-pilot pipelines</p>
          </div>
          <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-bold text-violet-300">
            {series.filter((s) => s.active).length} Active
          </span>
        </div>

        <div className="space-y-3">
          {series.map((s) => (
            <div
              key={s.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-zinc-900/65 p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-white">{s.title}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      s.active ? "bg-emerald-500/20 text-emerald-300" : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {s.active ? "Running" : "Paused"}
                  </span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                    {s.cadence} · {s.publishTime}
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  {s.niche} · {s.publishMode === "autopilot" ? "Full Auto-Pilot" : "Review Before Publishing"} · Channels:{" "}
                  {s.platforms.map((p) => accounts[p]?.name || p).join(", ")}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleSeriesActive(s.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-zinc-200 transition hover:border-violet-400"
                >
                  {s.active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {s.active ? "Pause" : "Resume"}
                </button>
                <button
                  type="button"
                  disabled={series.length <= 1}
                  onClick={() => onDeleteSeries(s.id)}
                  title={series.length <= 1 ? "Keep at least one series" : "Delete series"}
                  className="inline-flex items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-300 transition hover:bg-red-500/20 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Auto-Posting Queue */}
      <section className="fs-glass rounded-2xl p-6">
        <div className="mb-4 flex items-center gap-2">
          <Calendar className="h-4 w-4 text-fuchsia-400" />
          <h2 className="text-base font-extrabold text-white">Auto-Posting Queue</h2>
        </div>

        <div className="space-y-2.5">
          {episodes.map((ep) => {
            const parent = series.find((s) => s.id === ep.seriesId);
            return (
              <div
                key={ep.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-zinc-900/65 p-3 sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-3">
                  <div className="h-14 w-9 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-zinc-950">
                    {thumbs[ep.id] && <img src={thumbs[ep.id]} alt={ep.title} className="h-full w-full object-cover" />}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-white">{ep.title}</div>
                    <div className="mt-0.5 text-xs text-zinc-400">
                      {parent?.title || "Series"} · EP #{ep.number} · {ep.scheduledFor}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2.5 sm:justify-end">
                  <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusClass(ep.status)}`}>
                    {ep.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenEpisodeInStudio(ep.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-xs font-bold text-violet-200 transition hover:bg-violet-500/25"
                  >
                    Open
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Production Backend Blueprint */}
      <section className="fs-glass rounded-2xl p-6">
        <div className="mb-4 flex items-center gap-2">
          <Server className="h-4 w-4 text-violet-400" />
          <div>
            <h2 className="text-base font-extrabold text-white">Production Backend Blueprint</h2>
            <p className="text-xs text-zinc-400">5 core cloud services for scale-out rendering &amp; official OAuth auto-posting</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              icon: Sparkles,
              title: "1. Script LLM",
              detail: "Gemini / GPT structured JSON hook + 4-beat viral retention scripts & SEO hashtags",
            },
            {
              icon: Cpu,
              title: "2. Visuals & TTS API",
              detail: "Nano Banana / Flux 9:16 scene images + ElevenLabs / Cloud Neural TTS voiceovers",
            },
            {
              icon: Film,
              title: "3. FFmpeg / Remotion",
              detail: "Serverless 1080×1920 Ken Burns, word-level ASS captions & -14 LUFS audio mixing",
            },
            {
              icon: KeyRound,
              title: "4. OAuth Social APIs",
              detail: "TikTok Content Posting API, Meta Graph Reels API & YouTube Data v3 Shorts upload",
            },
            {
              icon: CreditCard,
              title: "5. Cron + Stripe",
              detail: "Timezone-aware job queue (BullMQ / Cloudflare Cron) + Stripe subscription metering",
            },
          ].map((svc) => {
            const Icon = svc.icon;
            return (
              <div key={svc.title} className="rounded-xl border border-white/10 bg-zinc-900/75 p-4">
                <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-violet-300">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="text-xs font-bold text-white">{svc.title}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{svc.detail}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
