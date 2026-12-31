import { useMemo, useState, type FormEvent } from "react";
import { ArrowRight, CalendarClock, Check, Palette, Play, Sparkles, Wand2, X } from "lucide-react";
import { NICHE_PRESETS } from "./data";
import { renderStaticPreviewDataUrl } from "./canvasRenderer";
import type { Episode } from "./types";

interface Props {
  showcaseEpisodes: Episode[];
  onStartWizard: (niche: string, customTopic?: string) => void;
  onOpenAndPlayEpisode: (episodeId: string) => void;
}

const SHOWCASE_META: Record<string, { label: string; styleTag: string }> = {
  "ep-myth-1": { label: "Mythology", styleTag: "Cinematic 4K" },
  "ep-scary-1": { label: "Scary Stories", styleTag: "Dark Realism" },
  "ep-anime-1": { label: "Anime Stories", styleTag: "Vibrant Anime" },
  "ep-history-1": { label: "History", styleTag: "Classical Oil Painting" },
};

export default function HomeView({ showcaseEpisodes, onStartWizard, onOpenAndPlayEpisode }: Props) {
  const [customNiche, setCustomNiche] = useState("");

  const posters = useMemo(() => {
    const map: Record<string, string> = {};
    showcaseEpisodes.forEach((ep) => {
      map[ep.id] = renderStaticPreviewDataUrl(ep);
    });
    return map;
  }, [showcaseEpisodes]);

  const handleQuickStart = (e: FormEvent) => {
    e.preventDefault();
    const val = customNiche.trim();
    if (!val) {
      onStartWizard("Mythology", "");
      return;
    }
    const matched = NICHE_PRESETS.find((n) => n.name.toLowerCase() === val.toLowerCase());
    if (matched) {
      onStartWizard(matched.name, "");
    } else {
      onStartWizard("Viral Stories", val);
    }
  };

  return (
    <div className="space-y-16 pb-16">
      {/* Hero Section */}
      <section className="fs-hero-glow relative overflow-hidden border-b border-white/5 px-4 pb-16 pt-12 sm:px-6 lg:px-8 lg:pt-16">
        <div className="mx-auto max-w-4xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-4 py-1.5 text-xs font-semibold text-violet-200 shadow-[0_0_24px_rgba(139,92,246,0.25)]">
            <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />
            <span>AI Faceless Reels Generator on Auto-Pilot · 6–10 Videos/Day · $0 Credits</span>
          </div>

          <h1 className="mx-auto max-w-3xl bg-gradient-to-b from-white via-zinc-100 to-zinc-400 bg-clip-text text-4xl font-black tracking-tight text-transparent sm:text-5xl lg:text-6xl">
            Create viral faceless videos on auto-pilot
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
            The only local AI studio that writes 3-part cliffhanger stories (Part 1, 2 &amp; 3), renders 3D animated &amp;
            4K vertical scenes with 8 free Neural voices or your own voice, and auto-posts 6–10 videos/day to TikTok,
            Instagram Reels, and YouTube Shorts.
          </p>

          {/* Quick-Start Bar */}
          <form onSubmit={handleQuickStart} className="mx-auto mt-8 flex max-w-2xl flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Wand2 className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-400" />
              <input
                type="text"
                value={customNiche}
                onChange={(e) => setCustomNiche(e.target.value)}
                placeholder="Type any niche or story idea (e.g., Ancient Mysteries, Space Horrors)..."
                className="w-full rounded-xl border border-white/10 bg-zinc-900/90 py-3.5 pl-11 pr-4 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/30"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-violet-600/30 transition hover:brightness-110"
            >
              <span>Create Your First Video</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Preset Niche Pills */}
          <div className="mx-auto mt-5 flex max-w-3xl flex-wrap items-center justify-center gap-2">
            {NICHE_PRESETS.map((niche) => (
              <button
                key={niche.id}
                type="button"
                onClick={() => onStartWizard(niche.name, "")}
                className="rounded-full border border-white/10 bg-zinc-900/70 px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-violet-500/50 hover:bg-violet-500/15 hover:text-white"
              >
                {niche.name}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4-Column 9:16 Showcase Grid */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-7 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-violet-400">Live Interactive Previews</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Signature 4K &amp; 3D Faceless Styles
            </h2>
          </div>
          <p className="text-xs text-zinc-400 sm:text-sm">Click any 9:16 card to open and play immediately in the Studio</p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {showcaseEpisodes.slice(0, 4).map((ep) => {
            const meta = SHOWCASE_META[ep.id] || { label: ep.title, styleTag: ep.artStyle };
            return (
              <button
                key={ep.id}
                type="button"
                onClick={() => onOpenAndPlayEpisode(ep.id)}
                className="group relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-950 text-left shadow-xl transition duration-300 hover:-translate-y-1 hover:border-violet-500/50 hover:shadow-violet-600/20"
              >
                <div className="relative aspect-[9/16] w-full overflow-hidden bg-zinc-900">
                  {posters[ep.id] && (
                    <img
                      src={posters[ep.id]}
                      alt={ep.title}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/35 to-black/20" />

                  <div className="absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
                    <span className="rounded-full border border-white/15 bg-black/60 px-2.5 py-1 text-[11px] font-bold text-violet-200 backdrop-blur-md">
                      {meta.styleTag}
                    </span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-zinc-200 backdrop-blur-md">
                      9:16 · 16s
                    </span>
                  </div>

                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-xl shadow-violet-600/40 transition duration-300 group-hover:scale-110">
                      <Play className="ml-0.5 h-6 w-6 fill-current" />
                    </div>
                  </div>

                  <div className="absolute inset-x-0 bottom-0 p-4">
                    <span className="mb-1.5 inline-block text-[11px] font-bold uppercase tracking-wider text-fuchsia-300">
                      {meta.label}
                    </span>
                    <h3 className="text-sm font-bold leading-snug text-white">{ep.title}</h3>
                    <p className="mt-1.5 line-clamp-2 rounded-lg border border-white/10 bg-black/55 px-2.5 py-1.5 text-xs font-medium text-yellow-300">
                      &ldquo;{ep.hook}&rdquo;
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3-Step How It Works */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-fuchsia-400">Zero Camera · Zero Editing Hassle</p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">How FacelessStudio Works</h2>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {[
            {
              step: "01",
              title: "Create a Series (Part 1, 2 & 3)",
              desc: "Choose Storytelling, Top 5 Lists, or How To Guides, pick your niche, and auto-split stories into viral Part 1, 2, and 3 cliffhangers.",
              icon: Wand2,
            },
            {
              step: "02",
              title: "Customize 3D, 4K & Voice",
              desc: "Pick from 6 art worlds (including 3D Pixar & 3D Lego), 8 free downloadable 48kHz Neural voices or record your own voice in Voice Lab.",
              icon: Palette,
            },
            {
              step: "03",
              title: "Auto-Post 6–10 Videos/Day",
              desc: "5 built-in local agents render 1080×1920 videos with ducked music, run Pre-Publish QA, and auto-post for $0 Antigravity credits.",
              icon: CalendarClock,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="fs-glass relative overflow-hidden rounded-2xl p-6 transition hover:border-violet-500/35"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/25 to-fuchsia-500/25 text-violet-300 ring-1 ring-violet-500/30">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-2xl font-black text-white/10">{item.step}</span>
                </div>
                <h3 className="text-lg font-bold text-white">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3-Column Comparison Matrix modeled after facelessreels.com */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-violet-400">Built Directly Into Your PC · $0 Credits</p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Why Creators Choose FacelessStudio
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="fs-glass rounded-2xl border-red-500/20 p-6">
            <div className="text-base font-bold text-zinc-200">Hiring Video Editors</div>
            <div className="mt-1 text-xs text-red-400">$50–$200 per video</div>
            <ul className="mt-4 space-y-2.5 text-xs text-zinc-400">
              {["Slow 2–4 day turnaround", "Expensive monthly retainers", "Inconsistent pacing & captions"].map((line) => (
                <li key={line} className="flex items-center gap-2">
                  <X className="h-4 w-4 shrink-0 text-red-400" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="fs-glass rounded-2xl border-amber-500/20 p-6">
            <div className="text-base font-bold text-zinc-200">Editing Yourself</div>
            <div className="mt-1 text-xs text-amber-400">3–5 hours every single day</div>
            <ul className="mt-4 space-y-2.5 text-xs text-zinc-400">
              {["Burnout keeping up 6–10 posts/day", "Manual captions, voice & SFX", "Easy to miss prime-time windows"].map((line) => (
                <li key={line} className="flex items-center gap-2">
                  <X className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="fs-glass rounded-2xl border-emerald-500/40 bg-gradient-to-br from-violet-950/40 via-zinc-900/90 to-emerald-950/30 p-6 shadow-xl shadow-emerald-950/20">
            <div className="flex items-center justify-between">
              <div className="text-base font-extrabold text-white">FacelessStudio Auto-Pilot</div>
              <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                $0 / Month
              </span>
            </div>
            <div className="mt-1 text-xs text-emerald-300">6–10 videos/day · 3D &amp; Part 1–3 · Local PC</div>
            <ul className="mt-4 space-y-2.5 text-xs text-zinc-200">
              {[
                "5 Built-In Local Agents (3D, Voice, Edit, QA, Auto-Post)",
                "Auto-splits stories into viral Part 1, Part 2 & Part 3 Finale",
                "8 Free 48kHz Neural Voices + My Own Voice Studio",
              ].map((line) => (
                <li key={line} className="flex items-center gap-2">
                  <Check className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
