import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { drawFrame, ensureFonts, H, HEADER_H, layoutVideo, rankColour, renderOverlay, W } from "../lib/frame";
import { formatTime, type Clip } from "../lib/clips";
import { NextIcon, PauseIcon, PlayIcon, PrevIcon } from "./Icons";

interface Props {
  title: string;
  clips: Clip[]; // uploaded clips, in final order
  headerHeight: number;
  onHeaderHeight: (h: number) => void;
  onClipTransform: (id: string, patch: { scale?: number; offsetX?: number; offsetY?: number }) => void;
  showRanking?: boolean;
  watermark?: string;
  countdownReveal?: boolean;
  subscribeCta?: boolean;
}

const SCALE = 0.5; // preview canvas renders at 540x960

export default function Preview({
  title,
  clips,
  headerHeight,
  onHeaderHeight,
  onClipTransform,
  showRanking = true,
  watermark,
  countdownReveal = false,
  subscribeCta = true,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [fonts, setFonts] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);

  useEffect(() => {
    ensureFonts().then(() => setFonts(true));
  }, []);

  const prevCountRef = useRef(0);
  const orderKey = clips.map((c) => c.id).join("|");
  useEffect(() => {
    // When a new clip is added (drop or link fetch), show it immediately in the live preview.
    // On shuffle or removal, reset cleanly to #1.
    if (clips.length > prevCountRef.current) {
      setIndex(clips.length - 1);
    } else {
      setIndex(0);
    }
    prevCountRef.current = clips.length;
    setPlaying(false);
    setTime(0);
  }, [orderKey, clips.length]);

  const i = Math.min(index, Math.max(0, clips.length - 1));
  const clip = clips[i] as Clip | undefined;

  const textsKey = clips.map((c) => `${c.text}\u0001${c.subtitle || ""}`).join("\u0000");
  const overlay = useMemo(
    () =>
      fonts
        ? renderOverlay({
            title,
            items: clips.length ? clips.map((c) => c.text) : [""],
            activeIndex: clips.length ? i : 0,
            subtitle: clip?.subtitle || "",
            headerHeight,
            showRanking,
            watermark,
            countdownReveal,
            subscribeCta,
          })
        : null,
    [fonts, title, textsKey, i, clips.length, clip?.subtitle, headerHeight, showRanking, watermark, countdownReveal, subscribeCta], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const rect = useMemo(
    () =>
      layoutVideo(clip?.width ?? 0, clip?.height ?? 0, headerHeight, {
        scale: clip?.scale ?? 1,
        offsetX: clip?.offsetX ?? 0,
        offsetY: clip?.offsetY ?? 0,
      }),
    [clip?.width, clip?.height, clip?.scale, clip?.offsetX, clip?.offsetY, headerHeight],
  );

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    const v = videoRef.current;
    const ready = !!clip?.previewable && !!v && v.readyState >= 2 && v.videoWidth > 0;
    if (!clip) {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, W, headerHeight);
      const g = ctx.createLinearGradient(0, headerHeight, 0, H);
      g.addColorStop(0, "#1a1a24");
      g.addColorStop(1, "#0b0b0f");
      ctx.fillStyle = g;
      ctx.fillRect(0, headerHeight, W, H - headerHeight);
      if (overlay) ctx.drawImage(overlay.canvas, 0, 0);
      return;
    }
    drawFrame(
      ctx,
      ready ? v : null,
      ready ? v!.videoWidth : 0,
      ready ? v!.videoHeight : 0,
      rect,
      overlay?.canvas ?? null,
      18,
      headerHeight,
    );
  }, [clip, overlay, rect, headerHeight]);

  // Redraw whenever the text, layout or clip changes.
  useEffect(() => {
    draw();
  }, [draw]);

  // Load the current clip into the hidden player.
  const playingRef = useRef(playing);
  playingRef.current = playing;
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (!clip?.url || !clip.previewable) {
      v.removeAttribute("src");
      v.load();
      return;
    }
    if (v.src !== clip.url) v.src = clip.url;
    v.currentTime = 0;
    if (playingRef.current) v.play().catch(() => setPlaying(false));
  }, [clip?.id, clip?.url, clip?.previewable]); // eslint-disable-line react-hooks/exhaustive-deps

  const advance = useCallback(() => {
    if (i < clips.length - 1) setIndex(i + 1);
    else setPlaying(false);
  }, [i, clips.length]);

  // Play / pause and the render loop.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !clip) return;
    if (!playing) {
      v.pause();
      draw();
      return;
    }
    if (!clip.previewable) {
      const t = setTimeout(advance, Math.max(1, clip.duration || 3) * 1000);
      draw();
      return () => clearTimeout(t);
    }
    v.play().catch(() => setPlaying(false));
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      draw();
      if (now - last > 100) {
        setTime(v.currentTime);
        last = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, clip, draw, advance]);

  const total = clips.reduce((s, c) => s + (c.duration || 0), 0);
  const elapsed = clips.slice(0, i).reduce((s, c) => s + (c.duration || 0), 0) + (clip?.previewable ? time : 0);

  const togglePlay = () => {
    if (!clips.length) return;
    const v = videoRef.current;
    if (!playing && i === clips.length - 1 && v && v.ended) {
      setIndex(0);
      if (clips.length === 1) v.currentTime = 0;
    }
    setPlaying((p) => !p);
  };

  const jump = (to: number) => {
    setTime(0);
    setIndex(Math.max(0, Math.min(clips.length - 1, to)));
  };

  // Interactive drag-to-pan and wheel-to-zoom directly on the phone canvas
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);

  const onCanvasPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!clip) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: clip.offsetX,
      origY: clip.offsetY,
      moved: false,
    };
  };

  const onCanvasPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d || !clip || !canvasRef.current) return;
    const bounds = canvasRef.current.getBoundingClientRect();
    const dxPx = e.clientX - d.startX;
    const dyPx = e.clientY - d.startY;
    if (Math.abs(dxPx) > 3 || Math.abs(dyPx) > 3) d.moved = true;
    if (!d.moved) return;
    const dx = Math.round((dxPx / bounds.width) * W);
    const dy = Math.round((dyPx / bounds.height) * H);
    onClipTransform(clip.id, {
      offsetX: Math.max(-480, Math.min(480, d.origX + dx)),
      offsetY: Math.max(-600, Math.min(600, d.origY + dy)),
    });
  };

  const onCanvasPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d && !d.moved) togglePlay();
  };

  const onCanvasWheel = (e: WheelEvent<HTMLCanvasElement>) => {
    if (!clip) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.06 : -0.06;
    const next = Math.max(0.5, Math.min(2.4, +(clip.scale + delta).toFixed(2)));
    onClipTransform(clip.id, { scale: next });
  };

  return (
    <section className="preview" aria-label="Live preview">
      <div className="preview-head">
        <h2 className="section-label">Live preview</h2>
        <span className="preview-res">1080 × 1920</span>
      </div>

      <div className="phone">
        <canvas
          ref={canvasRef}
          width={W * SCALE}
          height={H * SCALE}
          className="preview-canvas"
          title={clip ? "Drag to move video · Scroll to zoom · Click to play/pause" : undefined}
          onPointerDown={onCanvasPointerDown}
          onPointerMove={onCanvasPointerMove}
          onPointerUp={onCanvasPointerUp}
          onWheel={onCanvasWheel}
        />
        {!clips.length && (
          <div className="preview-empty">
            <p>Upload or paste a link to see it here.</p>
          </div>
        )}
        {clips.length > 0 && !playing && (
          <button type="button" className="big-play" onClick={togglePlay} aria-label="Play preview">
            <PlayIcon width={30} height={30} />
          </button>
        )}
        <video
          ref={videoRef}
          className="hidden-video"
          playsInline
          preload="auto"
          onLoadedData={draw}
          onSeeked={draw}
          onEnded={advance}
        />
      </div>

      <div className="transport">
        {showRanking && (
          <button type="button" className="icon-btn" onClick={() => jump(i - 1)} disabled={i === 0} aria-label="Previous clip">
            <PrevIcon />
          </button>
        )}
        <button type="button" className="icon-btn play-btn" onClick={togglePlay} disabled={!clips.length} aria-label={playing ? "Pause" : "Play"}>
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        {showRanking && (
          <button type="button" className="icon-btn" onClick={() => jump(i + 1)} disabled={i >= clips.length - 1} aria-label="Next clip">
            <NextIcon />
          </button>
        )}
        <span className="time">
          {showRanking ? (clips.length ? `${i + 1} of ${clips.length}` : "No clips") : clips.length ? "Full video" : "No video"} · {formatTime(elapsed)} / {formatTime(total)}
        </span>
      </div>

      {showRanking && clips.length > 0 && (
        <div className="segments" role="tablist" aria-label="Clips in order">
          {clips.map((c, k) => {
            const col = rankColour(k + 1);
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={k === i}
                className={`segment${k === i ? " is-active" : ""}${k < i ? " is-done" : ""}`}
                style={{
                  flexGrow: Math.max(1, c.duration || 1),
                  ...(k === i ? { background: col, color: "#111" } : { color: col }),
                }}
                onClick={() => jump(k)}
                title={`${k + 1}.${c.text ? ` ${c.text}` : ""}`}
              >
                <span>{k + 1}.</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="header-slider-box">
        <div className="transform-head">
          <span>Top Bar Height <b>{headerHeight === 0 ? "Hidden (0px)" : `${headerHeight}px`}</b></span>
          {headerHeight !== HEADER_H && (
            <button type="button" className="link-btn" onClick={() => onHeaderHeight(HEADER_H)}>
              Reset
            </button>
          )}
        </div>
        <input
          type="range"
          min={0}
          max={560}
          step={10}
          value={headerHeight}
          onChange={(e) => onHeaderHeight(parseInt(e.target.value, 10))}
          aria-label="Top black header bar height"
        />
        {clip && (
          <p className="drag-hint">Tip: Drag directly on the video to move it, or scroll to zoom.</p>
        )}
      </div>
    </section>
  );
}
