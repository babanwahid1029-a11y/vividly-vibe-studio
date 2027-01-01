import { useCallback, useEffect, useState } from "react";
import {
  apiUrl,
  applyVividlyVibeBranding,
  connectStudioAccount,
  getAutopilotState,
  getStudioSessionStatus,
  pollJobUntilDone,
  saveAutopilotConfig,
  startFullAutopilot,
  type AutopilotConfig,
  type AutopilotJob,
  type AutopilotRunRecord,
  type BlockedCopyrightItem,
  type BrandAssets,
  type StudioSessionStatus,
} from "../lib/autopilot";
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  DownloadIcon,
  RefreshIcon,
  SendIcon,
  SparklesIcon,
  TikTokIcon,
  YouTubeIcon,
} from "./Icons";

interface Props {
  onNotify: (msg: string) => void;
}

export default function AutopilotPanel({ onNotify }: Props) {
  const [config, setConfig] = useState<AutopilotConfig | null>(null);
  const [runs, setRuns] = useState<AutopilotRunRecord[]>([]);
  const [usedCount, setUsedCount] = useState(0);
  const [blockedCount, setBlockedCount] = useState(0);
  const [blockedLog, setBlockedLog] = useState<BlockedCopyrightItem[]>([]);
  const [brand, setBrand] = useState<BrandAssets>({ logoUrl: null, bannerUrl: null });
  const [sessions, setSessions] = useState<StudioSessionStatus | null>(null);
  const [checkingSessions, setCheckingSessions] = useState(false);
  const [connecting, setConnecting] = useState<"youtube" | "tiktok" | null>(null);
  const [job, setJob] = useState<AutopilotJob | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refreshState = useCallback(async () => {
    try {
      setLoadError(null);
      const data = await getAutopilotState();
      setConfig(data.config);
      setRuns(data.history.runs);
      setUsedCount(data.history.usedVideoIds.length);
      setBlockedCount(data.history.blockedCopyrightIds.length);
      setBlockedLog(data.history.blockedCopyrightLog || []);
      setBrand(data.brand || { logoUrl: null, bannerUrl: null });
      if (data.activeJob) {
        setJob(data.activeJob);
        if (data.activeJob.status === "running") {
          void pollJobUntilDone(data.activeJob.id, (j) => setJob(j)).then(() => refreshState());
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not connect to your 24/7 Autopilot server.";
      setLoadError(msg);
      onNotify(msg);
    }
  }, [onNotify]);

  const refreshSessions = useCallback(async () => {
    setCheckingSessions(true);
    try {
      const s = await getStudioSessionStatus();
      setSessions(s);
    } catch {
      /* ignore */
    } finally {
      setCheckingSessions(false);
    }
  }, []);

  useEffect(() => {
    void refreshState();
    void refreshSessions();
  }, [refreshState, refreshSessions]);

  const handleConnect = async (platform: "youtube" | "tiktok") => {
    setConnecting(platform);
    try {
      const res = await connectStudioAccount(platform);
      onNotify(res.message);
      setTimeout(() => void refreshSessions(), 2500);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not open Studio Chrome window.");
    } finally {
      setConnecting(null);
    }
  };

  const handleSaveSchedule = async (override?: Partial<AutopilotConfig>, regenerateSlots = false) => {
    if (!config) return;
    setSaving(true);
    try {
      const merged = { ...config, ...override };
      const { config: saved } = await saveAutopilotConfig({ ...merged, regenerateSlots });
      setConfig(saved);
      onNotify(
        saved.schedule.enabled
          ? `Full Hands-Free Autopilot ON — ${saved.schedule.todaySlots.length} videos scheduled today (${saved.schedule.minPerDay}–${saved.schedule.maxPerDay}/day).`
          : "Autopilot settings saved.",
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleRunAutonomousNow = async (publish: boolean) => {
    if (!config || job?.status === "running") return;
    try {
      const { jobId, job: started } = await startFullAutopilot({
        sources: ["all"],
        clipCount: config.clipCount,
        maxClipSeconds: config.maxClipSeconds,
        shuffleOrder: true,
        comedyMode: config.comedyMode,
        copyrightGuard: config.copyrightGuard,
        countdownReveal: config.countdownReveal,
        subscribeCta: config.subscribeCta,
        platforms: config.platforms,
        visibility: config.visibility,
        madeForKids: config.madeForKids,
        watermark: config.watermark,
        publish,
      });
      setJob(started);
      const finalJob = await pollJobUntilDone(jobId, (j) => setJob(j));
      await refreshState();
      if (finalJob.status === "done") {
        onNotify(
          publish
            ? "Autonomous video created, edited, and published to YouTube Shorts & TikTok!"
            : "Autonomous comedy Short created and ready to inspect!",
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not start Autopilot.");
    }
  };

  const handleApplyBranding = async () => {
    if (job?.status === "running") return;
    try {
      const { jobId, job: started } = await applyVividlyVibeBranding({ youtube: true, tiktok: true });
      setJob(started);
      const finalJob = await pollJobUntilDone(jobId, (j) => setJob(j));
      await refreshState();
      if (finalJob.status === "done") {
        onNotify("Vividly Vibe branding flow completed!");
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not start branding uploader.");
    }
  };

  if (!config) {
    return (
      <section className="autopilot-shell">
        <div className="ap-card">
          {loadError ? (
            <>
              <h2 className="ap-heading">Connect to Your 24/7 Autopilot Server</h2>
              <p className="ap-sub">
                GitHub Pages hosts the website frontend, whilst your 24/7 Autopilot &amp; Studio Publisher runs on your PC at <code>http://localhost:5173</code>.
              </p>
              <p className="url-error" style={{ marginTop: 10 }}>{loadError}</p>
              <div className="ap-actions">
                <button type="button" className="ap-btn-gold" onClick={() => void refreshState()}>
                  Retry Connection
                </button>
                <a className="ap-btn-outline" href="http://localhost:5173/" target="_blank" rel="noreferrer">
                  Open Local Autopilot Studio (localhost:5173)
                </a>
              </div>
            </>
          ) : (
            <p className="ap-muted">Loading Autonomous Autopilot…</p>
          )}
        </div>
      </section>
    );
  }

  const isRunning = job?.status === "running";
  const pct = job ? Math.round((job.progress || 0) * 100) : 0;
  const completedSet = new Set(config.schedule.completedSlots || []);

  return (
    <section className="autopilot-shell" aria-label="Hands-Free Autopilot and Publishing">
      <div className="ap-grid">
        {/* Column 1: Zero-Input 3-6/Day Autopilot + Channels + Brand Kit */}
        <div className="ap-col">
          {/* Master Hands-Free Autopilot */}
          <div className={`ap-card auto-master-card${config.schedule.enabled ? " is-live" : ""}`}>
            <div className="ap-card-head">
              <div>
                <span className="auto-tag"><SparklesIcon width={14} height={14} /> Zero-Input Full Autopilot</span>
                <h2 className="ap-heading" style={{ marginTop: 6 }}>
                  3–6 Viral Videos / Day Automatically
                </h2>
                <p className="ap-sub">
                  No prompts needed. Automatically finds viral YouTube &amp; social videos, blocks copyrighted clips permanently, edits funny subtitles &amp; snappy cuts, and publishes to <strong>YouTube Shorts</strong> &amp; <strong>TikTok Normal Video</strong>.
                </p>
              </div>
              <label className="ap-switch">
                <input
                  type="checkbox"
                  checked={config.schedule.enabled}
                  disabled={saving}
                  onChange={(e) =>
                    void handleSaveSchedule(
                      { schedule: { ...config.schedule, enabled: e.target.checked } },
                      e.target.checked,
                    )
                  }
                />
                <span>{config.schedule.enabled ? "LIVE" : "Paused"}</span>
              </label>
            </div>

            <div className="guard-row">
              <span className="guard-pill ok">USA · UK · Canada Tier-1 Peak Window</span>
              <span className="guard-pill ok">Copyright Guard ON · {blockedCount} blocked</span>
              <span className="guard-pill ok">100% Single-Theme · 10–14s / clip</span>
              <span className="guard-pill">{usedCount} clips remembered</span>
            </div>

            <div className="ap-row-3">
              <label className="ap-mini-field">
                <span className="field-label">Daily Volume</span>
                <select
                  className="ap-select"
                  value={`${config.schedule.minPerDay}-${config.schedule.maxPerDay}`}
                  onChange={(e) => {
                    const [lo, hi] = e.target.value.split("-").map(Number);
                    setConfig({
                      ...config,
                      schedule: { ...config.schedule, minPerDay: lo, maxPerDay: hi },
                    });
                  }}
                >
                  <option value="6-10">6 to 10 videos / day (High Growth)</option>
                  <option value="8-12">8 to 12 videos / day (Ultra Scale)</option>
                  <option value="10-14">10 to 14 videos / day (Max)</option>
                  <option value="3-6">3 to 6 videos / day (Standard)</option>
                  <option value="3-3">3 videos / day</option>
                  <option value="4-4">4 videos / day</option>
                  <option value="5-5">5 videos / day</option>
                  <option value="6-6">6 videos / day</option>
                  <option value="8-8">8 videos / day</option>
                  <option value="10-10">10 videos / day</option>
                </select>
              </label>

              <label className="ap-mini-field">
                <span className="field-label">Active Window</span>
                <select
                  className="ap-select"
                  value={`${config.schedule.windowStart}-${config.schedule.windowEnd}`}
                  onChange={(e) => {
                    const [windowStart, windowEnd] = e.target.value.split("-");
                    setConfig({
                      ...config,
                      schedule: { ...config.schedule, windowStart, windowEnd },
                    });
                  }}
                >
                  <option value="08:30-02:00">08:30 – 02:00 (Full Global Prime)</option>
                  <option value="16:00-02:30">16:00 – 02:30 (USA / UK / Canada Prime)</option>
                  <option value="09:00-22:30">09:00 – 22:30 (Local Daytime)</option>
                  <option value="08:00-23:00">08:00 – 23:00 (All Day)</option>
                </select>
              </label>

              <label className="ap-mini-field">
                <span className="field-label">Visibility</span>
                <select
                  className="ap-select"
                  value={config.visibility}
                  onChange={(e) =>
                    setConfig({ ...config, visibility: e.target.value as AutopilotConfig["visibility"] })
                  }
                >
                  <option value="public">Public (Immediate)</option>
                  <option value="unlisted">Unlisted (YT) / Everyone (TT)</option>
                  <option value="private">Private / Only You</option>
                </select>
              </label>
            </div>

            <div className="ap-toggles">
              <label className="ap-check">
                <input
                  type="checkbox"
                  checked={config.platforms.youtube}
                  onChange={(e) =>
                    setConfig({ ...config, platforms: { ...config.platforms, youtube: e.target.checked } })
                  }
                />
                <span>YouTube Shorts</span>
              </label>
              <label className="ap-check">
                <input
                  type="checkbox"
                  checked={config.platforms.tiktok}
                  onChange={(e) =>
                    setConfig({ ...config, platforms: { ...config.platforms, tiktok: e.target.checked } })
                  }
                />
                <span>TikTok Normal Video</span>
              </label>
              <label className="ap-check">
                <input
                  type="checkbox"
                  checked={config.tiktokViralSound !== false}
                  onChange={(e) => setConfig({ ...config, tiktokViralSound: e.target.checked })}
                />
                <span>TikTok Viral BG Music (-24 dB under Main Audio)</span>
              </label>
              <label className="ap-check">
                <input
                  type="checkbox"
                  checked={config.comedyMode}
                  onChange={(e) => setConfig({ ...config, comedyMode: e.target.checked })}
                />
                <span>Funny Auto-Edit &amp; Subtitles</span>
              </label>
              <label className="ap-check">
                <input
                  type="checkbox"
                  checked={config.copyrightGuard}
                  onChange={(e) => setConfig({ ...config, copyrightGuard: e.target.checked })}
                />
                <span>Strict Copyright Guard</span>
              </label>
              <label className="ap-check">
                <input
                  type="checkbox"
                  checked={config.countdownReveal}
                  onChange={(e) => setConfig({ ...config, countdownReveal: e.target.checked })}
                />
                <span>Countdown 5 → 1 Retention Hook</span>
              </label>
              <label className="ap-check">
                <input
                  type="checkbox"
                  checked={config.subscribeCta}
                  onChange={(e) => setConfig({ ...config, subscribeCta: e.target.checked })}
                />
                <span>Follow (TikTok) + Subscribe (YouTube) CTAs</span>
              </label>
            </div>

            {config.schedule.todaySlots?.length > 0 && (
              <div className="slots-box">
                <span className="field-label" style={{ marginBottom: 8 }}>
                  <ClockIcon width={13} height={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                  Today's Auto-Publish Schedule ({completedSet.size}/{config.schedule.todaySlots.length} done)
                </span>
                <div className="slot-row">
                  {config.schedule.todaySlots.map((slot) => (
                    <span key={slot} className={`slot-pill${completedSet.has(slot) ? " is-done" : ""}`}>
                      {completedSet.has(slot) ? "✓ " : ""}
                      {slot}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="ap-actions">
              <button
                type="button"
                className="ap-btn-gold"
                onClick={() => void handleRunAutonomousNow(true)}
                disabled={isRunning}
              >
                <SendIcon width={17} height={17} />
                {isRunning ? "Autopilot Running…" : "Run 1 Autonomous Video & Publish Now"}
              </button>
              <button
                type="button"
                className="ap-btn-dark"
                onClick={() => void handleRunAutonomousNow(false)}
                disabled={isRunning}
              >
                <SparklesIcon width={16} height={16} /> Test Auto-Create Only
              </button>
              <button
                type="button"
                className="ap-btn-outline"
                onClick={() => void handleSaveSchedule(undefined, true)}
                disabled={saving}
              >
                <CheckIcon width={15} height={15} /> {saving ? "Saving…" : "Save & Refresh Slots"}
              </button>
            </div>
          </div>

          {/* Connected Studio Channels */}
          <div className="ap-card">
            <div className="ap-card-head">
              <div>
                <h2 className="ap-heading">Connected Channels</h2>
                <p className="ap-sub">
                  Sign in once inside Chrome — publishes immediately as YouTube Shorts &amp; Normal TikTok Videos.
                </p>
              </div>
              <button
                type="button"
                className="ap-icon-action"
                onClick={() => void refreshSessions()}
                disabled={checkingSessions}
              >
                <RefreshIcon width={15} height={15} />
                <span>{checkingSessions ? "Checking…" : "Refresh"}</span>
              </button>
            </div>

            <div className="channel-row">
              <div className={`channel-box${sessions?.youtube.connected ? " is-ok" : ""}`}>
                <div className="channel-meta">
                  <span className="channel-ico yt"><YouTubeIcon /></span>
                  <div>
                    <strong>YouTube Studio</strong>
                    <span className="channel-status">
                      <span className={`dot${sessions?.youtube.connected ? " on" : ""}`} />
                      {sessions?.youtube.connected ? "Connected" : "Not connected"}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="ap-btn-outline"
                  onClick={() => void handleConnect("youtube")}
                  disabled={connecting !== null}
                >
                  {connecting === "youtube" ? "Opening…" : sessions?.youtube.connected ? "Open Studio" : "Connect YouTube"}
                </button>
              </div>

              <div className={`channel-box${sessions?.tiktok.connected ? " is-ok" : ""}`}>
                <div className="channel-meta">
                  <span className="channel-ico tt"><TikTokIcon /></span>
                  <div>
                    <strong>TikTok Studio</strong>
                    <span className="channel-status">
                      <span className={`dot${sessions?.tiktok.connected ? " on" : ""}`} />
                      {sessions?.tiktok.connected ? "Connected" : "Not connected"}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="ap-btn-outline"
                  onClick={() => void handleConnect("tiktok")}
                  disabled={connecting !== null}
                >
                  {connecting === "tiktok" ? "Opening…" : sessions?.tiktok.connected ? "Open Studio" : "Connect TikTok"}
                </button>
              </div>
            </div>
          </div>

          {/* Vividly Vibe Brand Kit */}
          {(brand.logoUrl || brand.bannerUrl) && (
            <div className="ap-card">
              <div className="ap-card-head">
                <div>
                  <h2 className="ap-heading">Vividly Vibe Brand Identity</h2>
                  <p className="ap-sub">
                    Custom profile logo (1024×1024) &amp; YouTube safe-zone channel banner (2560×1440).
                  </p>
                </div>
              </div>

              <div className="brand-kit-grid">
                {brand.logoUrl && (
                  <div className="brand-asset-box">
                    <img src={`${import.meta.env.BASE_URL}brand/vividly-vibe-logo.png`} alt="Vividly Vibe Profile Logo" className="brand-logo-preview" />
                    <div className="brand-asset-foot">
                      <span>Profile Picture</span>
                      <a href={`${import.meta.env.BASE_URL}brand/vividly-vibe-logo.png`} download="vividly-vibe-logo.png" className="ap-hist-link">
                        PNG
                      </a>
                    </div>
                  </div>
                )}
                {brand.bannerUrl && (
                  <div className="brand-asset-box wide">
                    <img src={`${import.meta.env.BASE_URL}brand/vividly-vibe-banner.png`} alt="Vividly Vibe YouTube Channel Banner" className="brand-banner-preview" />
                    <div className="brand-asset-foot">
                      <span>YouTube Cover Banner (2560×1440)</span>
                      <a href={`${import.meta.env.BASE_URL}brand/vividly-vibe-banner.png`} download="vividly-vibe-banner.png" className="ap-hist-link">
                        PNG
                      </a>
                    </div>
                  </div>
                )}
              </div>

              <div className="ap-actions">
                <button
                  type="button"
                  className="ap-btn-gold"
                  onClick={() => void handleApplyBranding()}
                  disabled={isRunning}
                >
                  <SparklesIcon width={16} height={16} />
                  {isRunning ? "Working…" : "Apply Logo & Cover to YouTube & TikTok"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Column 2: Live Monitor + Copyright Guard Memory + History */}
        <div className="ap-col">
          {job && (
            <div className="ap-card ap-job-card">
              <div className="ap-card-head">
                <h2 className="ap-heading">
                  {job.status === "running"
                    ? "Autopilot Working…"
                    : job.status === "done"
                      ? "Task Complete"
                      : "Needs Attention"}
                </h2>
                <span className={`ap-badge ${job.status}`}>{job.status === "running" ? `${pct}%` : job.status}</span>
              </div>

              <p className="ap-stage">{job.stage}</p>
              <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                <div className="progress-fill" style={{ width: `${pct}%` }} />
              </div>

              {job.error && (
                <p className="url-error" role="alert">
                  <AlertIcon width={15} height={15} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  {job.error}
                </p>
              )}

              {job.result?.exportUrl && (
                <div className="ap-result-box">
                  <video className="ap-result-video" src={apiUrl(job.result.exportUrl)} controls playsInline />
                  <div className="ap-result-meta">
                    <strong>{job.result.title}</strong>
                    <a
                      className="ap-btn-outline"
                      href={apiUrl(job.result.exportUrl)}
                      download={job.result.exportFileName || "ranking-short.mp4"}
                    >
                      <DownloadIcon width={15} height={15} /> Save MP4
                    </a>
                  </div>
                </div>
              )}

              {job.result?.publishResults && (
                <div className="ap-pub-results">
                  {job.result.publishResults.youtube && (
                    <div className={`ap-pub-item ${job.result.publishResults.youtube.status}`}>
                      <YouTubeIcon width={16} height={16} />
                      <span>{job.result.publishResults.youtube.message}</span>
                    </div>
                  )}
                  {job.result.publishResults.tiktok && (
                    <div className={`ap-pub-item ${job.result.publishResults.tiktok.status}`}>
                      <TikTokIcon width={15} height={15} />
                      <span>{job.result.publishResults.tiktok.message}</span>
                    </div>
                  )}
                </div>
              )}

              {job.logs.length > 0 && (
                <div className="ap-log-box" aria-live="polite">
                  {job.logs.slice(-10).map((l, idx) => (
                    <div key={`${l.time}-${idx}`} className="ap-log-line">
                      <span>{new Date(l.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
                      <span>{l.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Copyright Guard Log */}
          <div className="ap-card">
            <div className="ap-card-head">
              <div>
                <h2 className="ap-heading">Copyright Guard Memory</h2>
                <p className="ap-sub">
                  Videos flagged with music labels, TV networks, or copyright notices are blocked permanently and never downloaded.
                </p>
              </div>
              <span className="ap-pill">{blockedCount} blocked</span>
            </div>
            {blockedLog.length === 0 ? (
              <p className="ap-muted">No copyrighted videos blocked yet — Guard checks every candidate before downloading.</p>
            ) : (
              <div className="ap-history">
                {blockedLog.slice(0, 6).map((b) => (
                  <div key={`${b.id}-${b.blockedAt}`} className="ap-hist-item">
                    <div className="ap-hist-main">
                      <strong>{b.title || b.id}</strong>
                      <span className="ap-hist-meta">{b.reason}</span>
                    </div>
                    <span className="ap-mini-badge error">Blocked</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Runs */}
          <div className="ap-card">
            <h2 className="ap-heading">Recent Autopilot &amp; Published Videos</h2>
            {runs.length === 0 ? (
              <p className="ap-muted">No automated videos yet. Switch Full Autopilot ON or hit "Run 1 Autonomous Video &amp; Publish Now".</p>
            ) : (
              <div className="ap-history">
                {runs.slice(0, 8).map((r) => (
                  <div key={r.id} className="ap-hist-item">
                    <div className="ap-hist-main">
                      <strong>{r.title || r.topic}</strong>
                      <span className="ap-hist-meta">
                        {new Date(r.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        {r.clipCount ? ` · ${r.clipCount} clips` : ""}
                      </span>
                    </div>
                    <div className="ap-hist-badges">
                      {r.publishResults?.youtube && (
                        <span className={`ap-mini-badge ${r.publishResults.youtube.status}`} title={r.publishResults.youtube.message}>
                          YT: {r.publishResults.youtube.status}
                        </span>
                      )}
                      {r.publishResults?.tiktok && (
                        <span className={`ap-mini-badge ${r.publishResults.tiktok.status}`} title={r.publishResults.tiktok.message}>
                          TT: {r.publishResults.tiktok.status}
                        </span>
                      )}
                      {r.exportUrl && (
                        <a className="ap-hist-link" href={apiUrl(r.exportUrl)} download={r.exportFileName || "short.mp4"}>
                          MP4
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
