import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import ClipCard from "./components/ClipCard";
import Preview from "./components/Preview";
import Modal from "./components/Modal";
import AutopilotPanel from "./components/AutopilotPanel";
import PublishModal from "./components/PublishModal";
import FacelessStudio from "./faceless/FacelessStudio";
import {
  AlertIcon,
  CheckIcon,
  DownloadIcon,
  LinkIcon,
  PlusIcon,
  ResetIcon,
  SendIcon,
  ShuffleIcon,
  SparklesIcon,
} from "./components/Icons";
import { emptyClip, fetchVideoFromUrl, formatTime, isVideoFile, readMetadata, shuffled, type Clip } from "./lib/clips";
import { cancelExport, ExportCancelled, exportVideo } from "./lib/exporter";
import { CHANNEL_HANDLE, ensureFonts, HEADER_H } from "./lib/frame";

type ExportState =
  | { status: "idle" }
  | { status: "running"; stage: string; progress: number; intent: "download" | "publish" }
  | { status: "done"; url: string; blob: Blob; fileName: string; size: number; publishTitle: string; publishHashtags: string; publishTexts: string[] }
  | { status: "error"; message: string };

type ViewMode = "studio" | "full" | "autopilot" | "faceless";

const DEFAULT_HASHTAGS = "#kurd #slemany #kurdistan #erbil #hawler #suli #suly #viral #funny #fyp #ranking";

const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "ranking-short";

export default function App() {
  const [view, setView] = useState<ViewMode>("studio");

  // ---------- Manual Studio (Multi-Clip Ranking) State ----------
  const [title, setTitle] = useState("");
  const [headerHeight, setHeaderHeight] = useState(HEADER_H);
  const [manualHashtags, setManualHashtags] = useState(DEFAULT_HASHTAGS);
  const [countdownReveal, setCountdownReveal] = useState(true);
  const [subscribeCta, setSubscribeCta] = useState(true);
  const [clips, setClips] = useState<Clip[]>(() => [emptyClip()]);

  // ---------- Manual Full Video (Single Link) State ----------
  const [fullClip, setFullClip] = useState<Clip>(() => emptyClip());
  const [fullLinkUrl, setFullLinkUrl] = useState("");
  const [fullFetching, setFullFetching] = useState(false);
  const [fullLinkError, setFullLinkError] = useState<string | null>(null);
  const [fullFetchedTitle, setFullFetchedTitle] = useState("");
  const [fullHeaderHeight, setFullHeaderHeight] = useState(0);
  const [fullWatermark, setFullWatermark] = useState(CHANNEL_HANDLE);
  const [fullHashtags, setFullHashtags] = useState(DEFAULT_HASHTAGS);
  const [fullFollowCta, setFullFollowCta] = useState(true);

  const [confirmReset, setConfirmReset] = useState(false);
  const [exp, setExp] = useState<ExportState>({ status: "idle" });
  const [publishOpen, setPublishOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const clipsRef = useRef(clips);
  clipsRef.current = clips;
  const fullClipRef = useRef(fullClip);
  fullClipRef.current = fullClip;

  useEffect(
    () => () => {
      clipsRef.current.forEach((c) => c.url && URL.revokeObjectURL(c.url));
      if (fullClipRef.current.url) URL.revokeObjectURL(fullClipRef.current.url);
    },
    [],
  );

  const ready = clips.filter((c) => c.file);
  const rankOf = new Map(ready.map((c, k) => [c.id, k + 1]));

  // ---------- Manual Studio File Handling ----------
  const attachFile = useCallback(async (id: string, file: File) => {
    const url = URL.createObjectURL(file);
    setClips((cs) =>
      cs.map((c) => {
        if (c.id !== id) return c;
        if (c.url) URL.revokeObjectURL(c.url);
        return { ...c, file, url, width: 0, height: 0, duration: 0, previewable: true };
      }),
    );
    const meta = await readMetadata(url);
    setClips((cs) => cs.map((c) => (c.id === id && c.url === url ? { ...c, ...meta } : c)));
  }, []);

  const handleFiles = (id: string, files: File[]) => {
    const videos = files.filter(isVideoFile);
    if (!videos.length) {
      setNotice("That doesn't look like a video file. Please choose an MP4, MOV or WebM.");
      return;
    }
    if (videos.length < files.length) setNotice("Some files were skipped because they aren't videos.");
    const extra = videos.slice(1).map(() => emptyClip());
    if (extra.length) {
      setClips((cs) => {
        const at = cs.findIndex((c) => c.id === id);
        const next = cs.slice();
        next.splice(at + 1, 0, ...extra);
        return next;
      });
    }
    attachFile(id, videos[0]);
    extra.forEach((c, k) => attachFile(c.id, videos[k + 1]));
  };

  const handleImportUrl = useCallback(
    async (id: string, url: string) => {
      const { file } = await fetchVideoFromUrl(url);
      await attachFile(id, file);
    },
    [attachFile],
  );

  // ---------- Manual Full Video Link Fetch ----------
  const handleFullLinkSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = fullLinkUrl.trim();
    if (!trimmed || fullFetching) return;
    setFullLinkError(null);
    setFullFetching(true);
    try {
      const { file, title: fetchedTitle } = await fetchVideoFromUrl(trimmed);
      const url = URL.createObjectURL(file);
      setFullClip((prev) => {
        if (prev.url) URL.revokeObjectURL(prev.url);
        return { ...prev, file, url, scale: 1, offsetX: 0, offsetY: 0, width: 0, height: 0, duration: 0, previewable: true };
      });
      setFullFetchedTitle(fetchedTitle || file.name.replace(/\.[^.]+$/, ""));
      setFullLinkUrl("");
      const meta = await readMetadata(url);
      setFullClip((prev) => (prev.url === url ? { ...prev, ...meta } : prev));
    } catch (err) {
      setFullLinkError(err instanceof Error ? err.message : "Could not fetch that video link.");
    } finally {
      setFullFetching(false);
    }
  };

  const setFullClipTransform = useCallback(
    (_id: string, patch: { scale?: number; offsetX?: number; offsetY?: number }) =>
      setFullClip((prev) => ({ ...prev, ...patch })),
    [],
  );

  const resetFullVideo = () => {
    if (fullClip.url) URL.revokeObjectURL(fullClip.url);
    setFullClip(emptyClip());
    setFullLinkUrl("");
    setFullLinkError(null);
    setFullFetchedTitle("");
    setFullHeaderHeight(0);
    setFullWatermark(CHANNEL_HANDLE);
    setFullHashtags(DEFAULT_HASHTAGS);
    setFullFollowCta(true);
  };

  const addSection = () => {
    const c = emptyClip();
    setClips((cs) => [...cs, c]);
    requestAnimationFrame(() =>
      cardRefs.current.get(c.id)?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
  };

  const removeSection = (id: string) => {
    setClips((cs) => {
      const target = cs.find((c) => c.id === id);
      if (target?.url) URL.revokeObjectURL(target.url);
      const next = cs.filter((c) => c.id !== id);
      return next.length ? next : [emptyClip()];
    });
  };

  const setText = (id: string, text: string) =>
    setClips((cs) => cs.map((c) => (c.id === id ? { ...c, text } : c)));

  const setSubtitle = (id: string, subtitle: string) =>
    setClips((cs) => cs.map((c) => (c.id === id ? { ...c, subtitle } : c)));

  const setClipTransform = useCallback(
    (id: string, patch: { scale?: number; offsetX?: number; offsetY?: number }) =>
      setClips((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c))),
    [],
  );

  // ---------- Shuffle with FLIP animation ----------
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const prevTops = useRef(new Map<string, number>());
  const animateNext = useRef(false);

  const shuffle = () => {
    if (clips.length < 2) return;
    prevTops.current = new Map(Array.from(cardRefs.current, ([id, el]) => [id, el.offsetTop]));
    animateNext.current = true;
    setClips((cs) => shuffled(cs));
  };

  useLayoutEffect(() => {
    if (!animateNext.current) return;
    animateNext.current = false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    cardRefs.current.forEach((el, id) => {
      const before = prevTops.current.get(id);
      if (before === undefined) return;
      const dy = before - el.offsetTop;
      if (!dy) return;
      el.animate(
        [{ transform: `translateY(${dy}px) scale(0.98)` }, { transform: "translateY(0) scale(1)" }],
        { duration: 560, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
      );
    });
  }, [clips]);

  // ---------- Reset ----------
  const doReset = () => {
    clips.forEach((c) => c.url && URL.revokeObjectURL(c.url));
    setClips([emptyClip()]);
    setTitle("");
    setHeaderHeight(HEADER_H);
    setManualHashtags(DEFAULT_HASHTAGS);
    setConfirmReset(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ---------- Export (Download or Direct Publish — works for BOTH Manual Studio & Manual Full Video) ----------
  const runExport = async (intent: "download" | "publish", mode: "studio" | "full" = "studio") => {
    const isFull = mode === "full";
    const targetClips = isFull ? (fullClip.file ? [fullClip] : []) : ready;
    if (!targetClips.length) return;

    const exportTitle = isFull ? "" : title.trim();
    const publishTitle = isFull ? fullFetchedTitle.trim() || "Viral Video" : title.trim() || "Ranking Viral Moments";
    const publishHashtags = isFull ? fullHashtags : manualHashtags;

    setExp({ status: "running", stage: "Preparing…", progress: 0, intent });
    try {
      await ensureFonts();
      const blob = await exportVideo(
        exportTitle,
        targetClips.map((c) => ({
          file: c.file!,
          text: isFull ? "" : c.text.trim(),
          subtitle: c.subtitle.trim(),
          scale: c.scale,
          offsetX: c.offsetX,
          offsetY: c.offsetY,
          width: c.width,
          height: c.height,
          duration: c.duration,
        })),
        ({ stage, progress }) => setExp({ status: "running", stage, progress, intent }),
        isFull
          ? {
              headerHeight: fullHeaderHeight,
              showRanking: false,
              watermark: fullWatermark.trim() || CHANNEL_HANDLE,
              countdownReveal: false,
              subscribeCta: fullFollowCta,
            }
          : {
              headerHeight,
              showRanking: true,
              countdownReveal,
              subscribeCta,
            },
      );
      const url = URL.createObjectURL(blob);
      const fileName = `${slug(publishTitle)}.mp4`;
      setExp({
        status: "done",
        url,
        blob,
        fileName,
        size: blob.size,
        publishTitle,
        publishHashtags,
        publishTexts: isFull ? [] : ready.map((c) => c.text.trim()),
      });
      if (intent === "publish") {
        setPublishOpen(true);
      } else {
        triggerDownload(url, fileName);
      }
    } catch (e) {
      if (e instanceof ExportCancelled) setExp({ status: "idle" });
      else setExp({ status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };

  const triggerDownload = (url: string, fileName: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const closeExport = () => {
    if (exp.status === "running") return;
    if (exp.status === "done") URL.revokeObjectURL(exp.url);
    setPublishOpen(false);
    setExp({ status: "idle" });
  };

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const empties = clips.length - ready.length;
  const pct = exp.status === "running" ? Math.round(exp.progress * 100) : 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}brand/vividly-vibe-logo.png`} alt="Vividly Vibe" className="brand-avatar" />
          <span className="brand-name">Vividly Vibe Studio</span>
        </div>

        <nav className="mode-tabs" aria-label="Workspace mode">
          <button
            type="button"
            className={`mode-tab${view === "studio" ? " is-active" : ""}`}
            onClick={() => setView("studio")}
          >
            Manual Studio
          </button>
          <button
            type="button"
            className={`mode-tab${view === "full" ? " is-active" : ""}`}
            onClick={() => setView("full")}
          >
            Manual Full Video
          </button>
          <button
            type="button"
            className={`mode-tab${view === "autopilot" ? " is-active" : ""}`}
            onClick={() => setView("autopilot")}
          >
            <SparklesIcon width={15} height={15} /> Autopilot &amp; Publish
          </button>
          <button
            type="button"
            className={`mode-tab${view === "faceless" ? " is-active" : ""}`}
            onClick={() => setView("faceless")}
          >
            <SparklesIcon width={15} height={15} /> FacelessStudio
          </button>
        </nav>

        <span className="topbar-note">Everything stays on your computer</span>
      </header>

      {view === "faceless" ? (
        <FacelessStudio onNotify={setNotice} />
      ) : view === "autopilot" ? (
        <main className="autopilot-main">
          <AutopilotPanel onNotify={setNotice} />
        </main>
      ) : view === "full" ? (
        <>
          <main className="layout">
            <div className="workspace">
              <section className="hashtags-block" style={{ marginTop: 0 }}>
                <label htmlFor="full-hashtags" className="section-label">
                  Hashtags (for YouTube Shorts &amp; Normal TikTok Video)
                </label>
                <input
                  id="full-hashtags"
                  className="subtitle-input"
                  type="text"
                  placeholder="#kurd #slemany #kurdistan #erbil #hawler #suli #suly"
                  value={fullHashtags}
                  maxLength={220}
                  onChange={(e) => setFullHashtags(e.target.value)}
                  autoComplete="off"
                />
                <div className="growth-toggles">
                  <label className="ap-check">
                    <input
                      type="checkbox"
                      checked={fullFollowCta}
                      onChange={(e) => setFullFollowCta(e.target.checked)}
                    />
                    <span>Finale Follow (TikTok) + Subscribe (YouTube) CTA</span>
                  </label>
                </div>
              </section>

              <article className="clip-card" aria-label="Full Video Link">
                <header className="clip-head">
                  <h2 className="clip-title">FULL VIDEO</h2>
                  {fullClip.file && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => {
                        if (fullClip.url) URL.revokeObjectURL(fullClip.url);
                        setFullClip((prev) => ({ ...emptyClip(), subtitle: prev.subtitle }));
                      }}
                    >
                      Change link
                    </button>
                  )}
                </header>

                {fullClip.file && fullClip.url ? (
                  <div className="clip-media">
                    {fullClip.previewable ? (
                      <video src={fullClip.url} controls playsInline preload="metadata" />
                    ) : (
                      <div className="no-preview">
                        <AlertIcon />
                        <p>This browser can&apos;t preview this format, but it will still be exported and published.</p>
                      </div>
                    )}
                    <div className="clip-meta">
                      <span className="file-name" title={fullClip.file.name}>{fullClip.file.name}</span>
                      <span className="file-info">
                        {fullClip.duration ? formatTime(fullClip.duration) : "—"}
                        {fullClip.width ? ` · ${fullClip.width}×${fullClip.height}` : ""}
                      </span>
                    </div>
                    <div className="transform-panel" aria-label="Scale and position for full video">
                      <div className="transform-head">
                        <span>Scale &amp; Position</span>
                        {(fullClip.scale !== 1 || fullClip.offsetX !== 0 || fullClip.offsetY !== 0) && (
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => setFullClipTransform(fullClip.id, { scale: 1, offsetX: 0, offsetY: 0 })}
                          >
                            Reset frame
                          </button>
                        )}
                      </div>
                      <div className="transform-sliders">
                        <label className="t-slider">
                          <span>Zoom <b>{Math.round(fullClip.scale * 100)}%</b></span>
                          <input
                            type="range"
                            min={0.5}
                            max={2.4}
                            step={0.02}
                            value={fullClip.scale}
                            onChange={(e) => setFullClipTransform(fullClip.id, { scale: parseFloat(e.target.value) })}
                          />
                        </label>
                        <label className="t-slider">
                          <span>Up / Down <b>{fullClip.offsetY > 0 ? `+${fullClip.offsetY}` : fullClip.offsetY}px</b></span>
                          <input
                            type="range"
                            min={-600}
                            max={600}
                            step={4}
                            value={fullClip.offsetY}
                            onChange={(e) => setFullClipTransform(fullClip.id, { offsetY: parseInt(e.target.value, 10) })}
                          />
                        </label>
                        <label className="t-slider">
                          <span>Left / Right <b>{fullClip.offsetX > 0 ? `+${fullClip.offsetX}` : fullClip.offsetX}px</b></span>
                          <input
                            type="range"
                            min={-480}
                            max={480}
                            step={4}
                            value={fullClip.offsetX}
                            onChange={(e) => setFullClipTransform(fullClip.id, { offsetX: parseInt(e.target.value, 10) })}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <form className="url-import" onSubmit={handleFullLinkSubmit}>
                      <div className="url-input-wrap">
                        <span className="url-icon" aria-hidden="true"><LinkIcon width={17} height={17} /></span>
                        <input
                          type="url"
                          className="url-input"
                          placeholder="Paste YouTube, TikTok, Instagram, Snapchat or any social link..."
                          value={fullLinkUrl}
                          disabled={fullFetching}
                          onChange={(e) => {
                            setFullLinkUrl(e.target.value);
                            if (fullLinkError) setFullLinkError(null);
                          }}
                          aria-label="Paste social media video link"
                        />
                      </div>
                      <button type="submit" className="url-btn" disabled={!fullLinkUrl.trim() || fullFetching}>
                        {fullFetching ? (
                          <>
                            <span className="spinner" aria-hidden="true" /> Fetching…
                          </>
                        ) : (
                          "Fetch video"
                        )}
                      </button>
                    </form>
                    {fullLinkError && (
                      <p className="url-error" role="alert">
                        {fullLinkError}
                      </p>
                    )}
                  </>
                )}

                <label className="field field-compact">
                  <span className="field-label">Watermark on video</span>
                  <input
                    type="text"
                    className="subtitle-input"
                    placeholder="@VividlyVibe"
                    value={fullWatermark}
                    maxLength={40}
                    onChange={(e) => setFullWatermark(e.target.value)}
                  />
                </label>

                <label className="field field-compact">
                  <span className="field-label">Subtitle for this clip (burned onto video)</span>
                  <input
                    type="text"
                    className="subtitle-input"
                    placeholder="e.g. Wait for it... no way that happened!"
                    value={fullClip.subtitle}
                    maxLength={140}
                    onChange={(e) => setFullClip((prev) => ({ ...prev, subtitle: e.target.value }))}
                  />
                </label>
              </article>
            </div>

            <aside className="preview-col">
              <Preview
                title=""
                clips={fullClip.file ? [fullClip] : []}
                headerHeight={fullHeaderHeight}
                onHeaderHeight={setFullHeaderHeight}
                onClipTransform={setFullClipTransform}
                showRanking={false}
                watermark={fullWatermark}
                countdownReveal={false}
                subscribeCta={fullFollowCta}
              />
            </aside>
          </main>

          <footer className="actionbar">
            <div className="actionbar-inner">
              <p className="actionbar-status" aria-live="polite">
                {fullClip.file ? "Full video ready — no rank numbers, watermark & CTA applied." : "Paste a social link above and click Fetch video."}
              </p>
              <div className="actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void runExport("download", "full")}
                  disabled={!fullClip.file}
                >
                  <DownloadIcon /> Download video
                </button>
                <button
                  type="button"
                  className="btn btn-publish"
                  onClick={() => void runExport("publish", "full")}
                  disabled={!fullClip.file}
                >
                  <SendIcon /> Publish YT &amp; TikTok
                </button>
                <button type="button" className="btn btn-ghost" onClick={resetFullVideo}>
                  <ResetIcon /> Reset
                </button>
              </div>
            </div>
          </footer>
        </>
      ) : (
        <>
          <main className="layout">
            <div className="workspace">
              <section className="title-block">
                <label htmlFor="main-title" className="section-label">Video title</label>
                <input
                  id="main-title"
                  className="title-input"
                  type="text"
                  placeholder="Enter your video title..."
                  value={title}
                  maxLength={90}
                  onChange={(e) => setTitle(e.target.value)}
                  autoComplete="off"
                />
              </section>

              <section className="hashtags-block">
                <label htmlFor="manual-hashtags" className="section-label">
                  Hashtags (for YouTube Shorts &amp; Normal TikTok Video)
                </label>
                <input
                  id="manual-hashtags"
                  className="subtitle-input"
                  type="text"
                  placeholder="#viral #funny #fyp #ranking"
                  value={manualHashtags}
                  maxLength={220}
                  onChange={(e) => setManualHashtags(e.target.value)}
                  autoComplete="off"
                />
                <div className="growth-toggles">
                  <label className="ap-check">
                    <input
                      type="checkbox"
                      checked={countdownReveal}
                      onChange={(e) => setCountdownReveal(e.target.checked)}
                    />
                    <span>Countdown 5 → 1 hook (&ldquo;WAIT FOR #1&rdquo;)</span>
                  </label>
                  <label className="ap-check">
                    <input
                      type="checkbox"
                      checked={subscribeCta}
                      onChange={(e) => setSubscribeCta(e.target.checked)}
                    />
                    <span>Finale Follow (TikTok) + Subscribe (YouTube) CTA</span>
                  </label>
                </div>
              </section>

              <div className="clip-list">
                {clips.map((clip, idx) => (
                  <ClipCard
                    key={clip.id}
                    clip={clip}
                    index={idx}
                    rank={rankOf.get(clip.id) ?? null}
                    canRemove={clips.length > 1 || !!clip.file || !!clip.text || !!clip.subtitle}
                    onFiles={(files) => handleFiles(clip.id, files)}
                    onImportUrl={(url) => handleImportUrl(clip.id, url)}
                    onText={(t) => setText(clip.id, t)}
                    onSubtitle={(s) => setSubtitle(clip.id, s)}
                    onTransform={(p) => setClipTransform(clip.id, p)}
                    onRemove={() => removeSection(clip.id)}
                    registerRef={(el) => {
                      if (el) cardRefs.current.set(clip.id, el);
                      else cardRefs.current.delete(clip.id);
                    }}
                  />
                ))}
              </div>

              <div className="plus-wrap">
                <button type="button" className="plus-btn" onClick={addSection} aria-label="Add another video">
                  <PlusIcon width={28} height={28} />
                </button>
                <span className="plus-label">Add video {clips.length + 1}</span>
              </div>
            </div>

            <aside className="preview-col">
              <Preview
                title={title}
                clips={ready}
                headerHeight={headerHeight}
                onHeaderHeight={setHeaderHeight}
                onClipTransform={setClipTransform}
                showRanking={true}
                countdownReveal={countdownReveal}
                subscribeCta={subscribeCta}
              />
            </aside>
          </main>

          <footer className="actionbar">
            <div className="actionbar-inner">
              <p className="actionbar-status" aria-live="polite">
                {ready.length === 0
                  ? "Upload at least one video to export or publish."
                  : `${ready.length} clip${ready.length > 1 ? "s" : ""} ready${empties ? ` · ${empties} empty skipped` : ""}`}
              </p>
              <div className="actions">
                <button type="button" className="btn btn-primary" onClick={() => void runExport("download", "studio")} disabled={!ready.length}>
                  <DownloadIcon /> Download video
                </button>
                <button type="button" className="btn btn-publish" onClick={() => void runExport("publish", "studio")} disabled={!ready.length}>
                  <SendIcon /> Publish YT &amp; TikTok
                </button>
                <button type="button" className="btn btn-secondary" onClick={shuffle} disabled={clips.length < 2}>
                  <ShuffleIcon /> Shuffle
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(true)}>
                  <ResetIcon /> Reset
                </button>
              </div>
            </div>
          </footer>
        </>
      )}

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}

      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} labelledBy="reset-title">
        <h2 id="reset-title" className="modal-title">Reset everything?</h2>
        <p className="modal-text">This removes all videos, all text, subtitles and the title. It can&apos;t be undone.</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setConfirmReset(false)} autoFocus>
            Keep my work
          </button>
          <button type="button" className="btn btn-danger" onClick={doReset}>
            Reset all
          </button>
        </div>
      </Modal>

      <Modal open={exp.status !== "idle" && !publishOpen} onClose={closeExport} labelledBy="export-title">
        {exp.status === "running" && (
          <>
            <h2 id="export-title" className="modal-title">
              {exp.intent === "publish" ? "Preparing video to publish" : "Creating your video"}
            </h2>
            <p className="modal-text">{exp.stage}</p>
            <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="progress-row">
              <span className="progress-pct">{pct}%</span>
              <span className="progress-hint">Keep this tab open while it renders.</span>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={cancelExport}>Cancel</button>
            </div>
          </>
        )}
        {exp.status === "done" && (
          <>
            <h2 id="export-title" className="modal-title with-icon">
              <span className="ok-badge"><CheckIcon /></span> Your video is ready
            </h2>
            <video className="result-video" src={exp.url} controls playsInline />
            <p className="modal-text small">
              {exp.fileName} · {(exp.size / 1024 / 1024).toFixed(1)} MB · 1080×1920 MP4
            </p>
            <div className="modal-actions wrap">
              <button type="button" className="btn btn-secondary" onClick={closeExport}>Close</button>
              <button type="button" className="ap-btn-dark" onClick={() => setPublishOpen(true)}>
                <SendIcon width={16} height={16} /> Publish to YouTube &amp; TikTok
              </button>
              <button type="button" className="btn btn-primary" onClick={() => triggerDownload(exp.url, exp.fileName)}>
                <DownloadIcon /> Download again
              </button>
            </div>
          </>
        )}
        {exp.status === "error" && (
          <>
            <h2 id="export-title" className="modal-title with-icon">
              <span className="err-badge"><AlertIcon /></span> Export didn&apos;t finish
            </h2>
            <p className="modal-text">{exp.message}</p>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={closeExport}>Close</button>
              <button type="button" className="btn btn-primary" onClick={() => void runExport("download", view === "full" ? "full" : "studio")}>
                Try again
              </button>
            </div>
          </>
        )}
      </Modal>

      <PublishModal
        open={publishOpen && exp.status === "done"}
        onClose={() => setPublishOpen(false)}
        videoBlob={exp.status === "done" ? exp.blob : null}
        fileName={exp.status === "done" ? exp.fileName : "ranking-short.mp4"}
        title={exp.status === "done" ? exp.publishTitle : title}
        manualHashtags={exp.status === "done" ? exp.publishHashtags : manualHashtags}
        clipTexts={exp.status === "done" ? exp.publishTexts : ready.map((c) => c.text.trim())}
        onNotify={setNotice}
      />
    </div>
  );
}
