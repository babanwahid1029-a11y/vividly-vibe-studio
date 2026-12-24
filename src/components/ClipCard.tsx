import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { ACCEPT, formatTime, type Clip } from "../lib/clips";
import { rankColour } from "../lib/frame";
import { AlertIcon, LinkIcon, UploadIcon, XIcon } from "./Icons";

interface Props {
  clip: Clip;
  index: number;
  /** Ranking number in the final video, or null if no file uploaded yet. */
  rank: number | null;
  canRemove: boolean;
  onFiles: (files: File[]) => void;
  onImportUrl: (url: string) => Promise<void>;
  onText: (text: string) => void;
  onSubtitle: (subtitle: string) => void;
  onTransform: (patch: { scale?: number; offsetX?: number; offsetY?: number }) => void;
  onRemove: () => void;
  registerRef: (el: HTMLElement | null) => void;
}

export default function ClipCard({
  clip,
  index,
  rank,
  canRemove,
  onFiles,
  onImportUrl,
  onText,
  onSubtitle,
  onTransform,
  onRemove,
  registerRef,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [fetching, setFetching] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) onFiles(files);
  };

  const dragProps = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop,
  };

  const handleLinkSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = linkUrl.trim();
    if (!trimmed || fetching) return;
    setLinkError(null);
    setFetching(true);
    try {
      await onImportUrl(trimmed);
      setLinkUrl("");
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : "Could not fetch that video link.");
    } finally {
      setFetching(false);
    }
  };

  return (
    <article className="clip-card" ref={registerRef} aria-label={`Video ${index + 1}`}>
      <header className="clip-head">
        <h2 className="clip-title">VIDEO {index + 1}</h2>
        {rank !== null && (
          <span
            className="rank-chip"
            title="Ranking number in the final video"
            style={{ color: rankColour(rank), background: `${rankColour(rank)}22` }}
          >
            {rank}.
          </span>
        )}
        <button
          type="button"
          className="icon-btn"
          onClick={onRemove}
          disabled={!canRemove}
          aria-label={`Remove video ${index + 1}`}
          title="Remove video"
        >
          <XIcon />
        </button>
      </header>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFiles(files);
          e.target.value = "";
        }}
      />

      {clip.file && clip.url ? (
        <div className={`clip-media${dragging ? " is-dragging" : ""}`} {...dragProps}>
          {clip.previewable ? (
            <video src={clip.url} controls playsInline preload="metadata" />
          ) : (
            <div className="no-preview">
              <AlertIcon />
              <p>This browser can't preview this format, but it will still be included in the export.</p>
            </div>
          )}
          <div className="clip-meta">
            <span className="file-name" title={clip.file.name}>{clip.file.name}</span>
            <span className="file-info">
              {clip.duration ? formatTime(clip.duration) : "—"}
              {clip.width ? ` · ${clip.width}×${clip.height}` : ""}
            </span>
            <button type="button" className="link-btn" onClick={() => inputRef.current?.click()}>Replace</button>
          </div>
          <div className="transform-panel" aria-label={`Scale and position for video ${index + 1}`}>
            <div className="transform-head">
              <span>Scale &amp; Position</span>
              {(clip.scale !== 1 || clip.offsetX !== 0 || clip.offsetY !== 0) && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onTransform({ scale: 1, offsetX: 0, offsetY: 0 })}
                >
                  Reset frame
                </button>
              )}
            </div>
            <div className="transform-sliders">
              <label className="t-slider">
                <span>Zoom <b>{Math.round(clip.scale * 100)}%</b></span>
                <input
                  type="range"
                  min={0.5}
                  max={2.4}
                  step={0.02}
                  value={clip.scale}
                  onChange={(e) => onTransform({ scale: parseFloat(e.target.value) })}
                />
              </label>
              <label className="t-slider">
                <span>Up / Down <b>{clip.offsetY > 0 ? `+${clip.offsetY}` : clip.offsetY}px</b></span>
                <input
                  type="range"
                  min={-600}
                  max={600}
                  step={4}
                  value={clip.offsetY}
                  onChange={(e) => onTransform({ offsetY: parseInt(e.target.value, 10) })}
                />
              </label>
              <label className="t-slider">
                <span>Left / Right <b>{clip.offsetX > 0 ? `+${clip.offsetX}` : clip.offsetX}px</b></span>
                <input
                  type="range"
                  min={-480}
                  max={480}
                  step={4}
                  value={clip.offsetX}
                  onChange={(e) => onTransform({ offsetX: parseInt(e.target.value, 10) })}
                />
              </label>
            </div>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            className={`dropzone${dragging ? " is-dragging" : ""}`}
            onClick={() => inputRef.current?.click()}
            disabled={fetching}
            {...dragProps}
          >
            <span className="dropzone-icon"><UploadIcon width={26} height={26} /></span>
            <span className="dropzone-main">Drop a video here or <u>browse</u></span>
            <span className="dropzone-sub">MP4, MOV or WebM · drop several to add them all at once</span>
          </button>

          <div className="url-divider" aria-hidden="true"><span>or paste a link</span></div>

          <form className="url-import" onSubmit={handleLinkSubmit}>
            <div className="url-input-wrap">
              <span className="url-icon" aria-hidden="true"><LinkIcon width={17} height={17} /></span>
              <input
                type="url"
                className="url-input"
                placeholder="Paste YouTube, TikTok, Instagram, Snapchat or any social link..."
                value={linkUrl}
                disabled={fetching}
                onChange={(e) => {
                  setLinkUrl(e.target.value);
                  if (linkError) setLinkError(null);
                }}
                aria-label={`Paste social media video link for video ${index + 1}`}
              />
            </div>
            <button type="submit" className="url-btn" disabled={!linkUrl.trim() || fetching}>
              {fetching ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Fetching…
                </>
              ) : (
                "Fetch video"
              )}
            </button>
          </form>

          {linkError && (
            <p className="url-error" role="alert">
              {linkError}
            </p>
          )}
        </>
      )}

      <label className="field">
        <span className="field-label">Text for this clip</span>
        <input
          type="text"
          className="text-input"
          placeholder="e.g. Nobody Saw That Coming"
          value={clip.text}
          maxLength={120}
          onChange={(e) => onText(e.target.value)}
        />
      </label>

      <label className="field field-compact">
        <span className="field-label">Subtitle for this clip (burned onto video)</span>
        <input
          type="text"
          className="subtitle-input"
          placeholder="e.g. Wait for it... physics really left the chat!"
          value={clip.subtitle}
          maxLength={140}
          onChange={(e) => onSubtitle(e.target.value)}
        />
      </label>
    </article>
  );
}
