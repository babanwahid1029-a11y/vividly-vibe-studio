import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import ClipCard from "./components/ClipCard";
import Preview from "./components/Preview";
import Modal from "./components/Modal";
import AutopilotPanel from "./components/AutopilotPanel";
import PublishModal from "./components/PublishModal";
import {
  AlertIcon,
  CheckIcon,
  DownloadIcon,
  PlusIcon,
  ResetIcon,
  SendIcon,
  ShuffleIcon,
  SparklesIcon,
} from "./components/Icons";
import { emptyClip, fetchVideoFromUrl, isVideoFile, readMetadata, shuffled, type Clip } from "./lib/clips";
import { cancelExport, ExportCancelled, exportVideo } from "./lib/exporter";
import { ensureFonts, HEADER_H } from "./lib/frame";

type ExportState =
  | { status: "idle" }
  | { status: "running"; stage: string; progress: number; intent: "download" | "publish" }
  | { status: "done"; url: string; blob: Blob; fileName: string; size: number }
  | { status: "error"; message: string };

type ViewMode = "studio" | "autopilot";

const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "ranking-short";

export default function App() {
  const [view, setView] = useState<ViewMode>("studio");
  const [title, setTitle] = useState("");
  const [headerHeight, setHeaderHeight] = useState(HEADER_H);
  const [manualHashtags, setManualHashtags] = useState("#kurd #slemany #kurdistan #erbil #hawler #suli #suly #viral #funny #fyp #ranking");
  const [countdownReveal, setCountdownReveal] = useState(true);
  const [subscribeCta, setSubscribeCta] = useState(true);
  const [clips, setClips] = useState<Clip[]>(() => [emptyClip()]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [exp, setExp] = useState<ExportState>({ status: "idle" });
  const [publishOpen, setPublishOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const clipsRef = useRef(clips);
  clipsRef.current = clips;

  useEffect(() => () => clipsRef.current.forEach((c) => c.url && URL.revokeObjectURL(c.url)), []);

  const ready = clips.filter((c) => c.file);
  const rankOf = new Map(ready.map((c, k) => [c.id, k + 1]));

  // ---------- File handling ----------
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
    setManualHashtags("#kurd #slemany #kurdistan #erbil #hawler #suli #suly #viral #funny #fyp #ranking");
    setConfirmReset(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ---------- Export (Download or Direct Publish) ----------
  const runExport = async (intent: "download" | "publish") => {
    if (!ready.length) return;
    setExp({ status: "running", stage: "Preparing…", progress: 0, intent });
    try {
      await ensureFonts();
      const blob = await exportVideo(
        title.trim(),
        ready.map((c) => ({
          file: c.file!,
          text: c.text.trim(),
          subtitle: c.subtitle.trim(),
          scale: c.scale,
          offsetX: c.offsetX,
          offsetY: c.offsetY,
          width: c.width,
          height: c.height,
          duration: c.duration,
        })),
        ({ stage, progress }) => setExp({ status: "running", stage, progress, intent }),
        { headerHeight, countdownReveal, subscribeCta },
      );
      const url = URL.createObjectURL(blob);
      const fileName = `${slug(title)}.mp4`;
      setExp({ status: "done", url, blob, fileName, size: blob.size });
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
            className={`mode-tab${view === "autopilot" ? " is-active" : ""}`}
            onClick={() => setView("autopilot")}
          >
            <SparklesIcon width={15} height={15} /> Autopilot &amp; Publish
          </button>
        </nav>

        <span className="topbar-note">Everything stays on your computer</span>
      </header>

      {view === "autopilot" ? (
        <main className="autopilot-main">
          <AutopilotPanel onNotify={setNotice} />
        </main>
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
                  maxLength={180}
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
                <button type="button" className="btn btn-primary" onClick={() => void runExport("download")} disabled={!ready.length}>
                  <DownloadIcon /> Download video
                </button>
                <button type="button" className="btn btn-publish" onClick={() => void runExport("publish")} disabled={!ready.length}>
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
        <p className="modal-text">This removes all videos, all text, subtitles and the title. It can't be undone.</p>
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
              <span className="err-badge"><AlertIcon /></span> Export didn't finish
            </h2>
            <p className="modal-text">{exp.message}</p>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={closeExport}>Close</button>
              <button type="button" className="btn btn-primary" onClick={() => void runExport("download")}>Try again</button>
            </div>
          </>
        )}
      </Modal>

      <PublishModal
        open={publishOpen && exp.status === "done"}
        onClose={() => setPublishOpen(false)}
        videoBlob={exp.status === "done" ? exp.blob : null}
        fileName={exp.status === "done" ? exp.fileName : "ranking-short.mp4"}
        title={title}
        manualHashtags={manualHashtags}
        clipTexts={ready.map((c) => c.text.trim())}
        onNotify={setNotice}
      />
    </div>
  );
}
