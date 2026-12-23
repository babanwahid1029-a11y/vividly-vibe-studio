import { useEffect, useState } from "react";
import Modal from "./Modal";
import {
  connectStudioAccount,
  getStudioSessionStatus,
  pollJobUntilDone,
  saveExportedBlob,
  startPublishJob,
  type AutopilotJob,
  type StudioSessionStatus,
} from "../lib/autopilot";
import { AlertIcon, CheckIcon, SendIcon, TikTokIcon, YouTubeIcon } from "./Icons";

interface Props {
  open: boolean;
  onClose: () => void;
  videoBlob: Blob | null;
  fileName: string;
  title: string;
  manualHashtags: string;
  clipTexts: string[];
  onNotify: (msg: string) => void;
}

function cleanTags(raw: string, includeShorts: boolean) {
  const tags = raw
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith("#") ? t : `#${t.replace(/^#+/, "")}`));
  const filtered = includeShorts ? tags : tags.filter((t) => !/^#shorts?$/i.test(t));
  const defaults = includeShorts ? ["#Shorts", "#viral", "#ranking"] : ["#fyp", "#viral", "#ranking"];
  return Array.from(new Set([...filtered, ...defaults])).slice(0, 8).join(" ");
}

export default function PublishModal({
  open,
  onClose,
  videoBlob,
  fileName,
  title,
  manualHashtags,
  clipTexts,
  onNotify,
}: Props) {
  const [ytTitle, setYtTitle] = useState("");
  const [ttCaption, setTtCaption] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"public" | "unlisted" | "private">("public");
  const [madeForKids, setMadeForKids] = useState(false);
  const [wantYT, setWantYT] = useState(true);
  const [wantTT, setWantTT] = useState(true);
  const [sessions, setSessions] = useState<StudioSessionStatus | null>(null);
  const [job, setJob] = useState<AutopilotJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const clean = title.trim() || "Ranking Viral Moments";
    const initialTags = manualHashtags.trim() || "#viral #funny #fyp #ranking";
    setHashtags(initialTags);
    setYtTitle(`${clean} #Shorts`.slice(0, 100));
    setTtCaption(`Wait for #1 😂 ${clean} — follow @VividlyVibe for daily drops!`.slice(0, 160));
    const lines = clipTexts.filter(Boolean).map((t, i) => `${i + 1}. ${t}`).join("\n");
    setDescription(
      [
        `🔥 ${clean} — agree with #1 or was #2 better? Drop your vote below! 👇`,
        lines ? `\n${lines}` : "",
        `\n🔔 Subscribe to Vividly Vibe for daily viral rankings:\nhttps://www.youtube.com/@VividlyVibe-16?sub_confirmation=1`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
    setJob(null);
    setError(null);
    setBusy(false);
    void getStudioSessionStatus()
      .then(setSessions)
      .catch(() => {});
  }, [open, title, manualHashtags, clipTexts]);

  const handlePublish = async () => {
    if (!videoBlob || busy) return;
    if (!wantYT && !wantTT) {
      setError("Select at least YouTube Shorts or TikTok.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ytTags = cleanTags(hashtags, true);
      const ttTags = cleanTags(hashtags, false);
      const finalYtDesc = `${description.trim()}\n\n${ytTags}`.trim();
      const finalTtCaption = `${ttCaption.trim()} ${ttTags}`.trim().slice(0, 220);

      const saved = await saveExportedBlob(videoBlob, fileName);
      const { jobId, job: started } = await startPublishJob({
        fileName: saved.fileName,
        title,
        youtubeTitle: ytTitle.trim() || `${title || "Ranking Short"} #Shorts`,
        tiktokCaption: finalTtCaption,
        description: finalYtDesc,
        visibility,
        madeForKids,
        platforms: { youtube: wantYT, tiktok: wantTT },
        clipCount: clipTexts.length,
      });
      setJob(started);
      const finalJob = await pollJobUntilDone(jobId, (j) => setJob(j));
      if (finalJob.status === "error") {
        setError(finalJob.error || "Publishing failed.");
      } else {
        onNotify("Published to YouTube Shorts & TikTok!");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish video.");
    } finally {
      setBusy(false);
    }
  };

  const handleQuickConnect = async (platform: "youtube" | "tiktok") => {
    try {
      const res = await connectStudioAccount(platform);
      onNotify(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open Chrome.");
    }
  };

  const pct = job ? Math.round((job.progress || 0) * 100) : 0;

  return (
    <Modal open={open} onClose={() => !busy && onClose()} labelledBy="pub-modal-title">
      <h2 id="pub-modal-title" className="modal-title with-icon">
        <SendIcon width={20} height={20} /> Publish to YouTube Shorts &amp; TikTok
      </h2>
      <p className="modal-text small">
        YouTube publishes as a <strong>YouTube Short</strong> (<code>#Shorts</code>); TikTok publishes as a <strong>Normal Video</strong> with your custom hashtags.
      </p>

      <div className="pub-platforms">
        <label className={`pub-plat-card${wantYT ? " is-on" : ""}`}>
          <input type="checkbox" checked={wantYT} onChange={(e) => setWantYT(e.target.checked)} disabled={busy} />
          <YouTubeIcon width={18} height={18} />
          <div>
            <strong>YouTube Shorts</strong>
            <span>{sessions?.youtube.connected ? "Connected · Short" : "Sign-in needed"}</span>
          </div>
          {!sessions?.youtube.connected && (
            <button type="button" className="link-btn" onClick={() => void handleQuickConnect("youtube")}>
              Connect
            </button>
          )}
        </label>

        <label className={`pub-plat-card${wantTT ? " is-on" : ""}`}>
          <input type="checkbox" checked={wantTT} onChange={(e) => setWantTT(e.target.checked)} disabled={busy} />
          <TikTokIcon width={16} height={16} />
          <div>
            <strong>TikTok Normal Video</strong>
            <span>{sessions?.tiktok.connected ? "Connected · Normal" : "Sign-in needed"}</span>
          </div>
          {!sessions?.tiktok.connected && (
            <button type="button" className="link-btn" onClick={() => void handleQuickConnect("tiktok")}>
              Connect
            </button>
          )}
        </label>
      </div>

      {!job ? (
        <div className="pub-form">
          <label className="ap-mini-field">
            <span className="field-label">YouTube Shorts Title</span>
            <input
              type="text"
              className="ap-select"
              maxLength={100}
              value={ytTitle}
              onChange={(e) => setYtTitle(e.target.value)}
              disabled={busy}
            />
          </label>
          <label className="ap-mini-field">
            <span className="field-label">TikTok Normal Video Caption</span>
            <input
              type="text"
              className="ap-select"
              maxLength={180}
              value={ttCaption}
              onChange={(e) => setTtCaption(e.target.value)}
              disabled={busy}
            />
          </label>
          <label className="ap-mini-field">
            <span className="field-label">Hashtags (applied to both platforms)</span>
            <input
              type="text"
              className="ap-select"
              placeholder="#viral #funny #fyp #ranking"
              value={hashtags}
              onChange={(e) => setHashtags(e.target.value)}
              disabled={busy}
            />
          </label>
          <label className="ap-mini-field">
            <span className="field-label">YouTube Description</span>
            <textarea
              className="ap-textarea"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={busy}
            />
          </label>
          <div className="ap-row-2">
            <label className="ap-mini-field">
              <span className="field-label">Visibility</span>
              <select
                className="ap-select"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as "public" | "unlisted" | "private")}
                disabled={busy}
              >
                <option value="public">Public (Immediate)</option>
                <option value="unlisted">Unlisted (YT) / Everyone (TT)</option>
                <option value="private">Private / Only You</option>
              </select>
            </label>
            <label className="ap-check" style={{ alignSelf: "end", paddingBottom: 10 }}>
              <input
                type="checkbox"
                checked={madeForKids}
                onChange={(e) => setMadeForKids(e.target.checked)}
                disabled={busy}
              />
              <span>Made for Kids</span>
            </label>
          </div>
        </div>
      ) : (
        <div className="pub-progress-wrap">
          <p className="ap-stage">{job.stage}</p>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
          {job.result?.publishResults && (
            <div className="ap-pub-results" style={{ marginTop: 12 }}>
              {job.result.publishResults.youtube && (
                <div className={`ap-pub-item ${job.result.publishResults.youtube.status}`}>
                  <CheckIcon width={15} height={15} />
                  <span>YouTube: {job.result.publishResults.youtube.message}</span>
                </div>
              )}
              {job.result.publishResults.tiktok && (
                <div className={`ap-pub-item ${job.result.publishResults.tiktok.status}`}>
                  <CheckIcon width={15} height={15} />
                  <span>TikTok: {job.result.publishResults.tiktok.message}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="url-error" role="alert">
          <AlertIcon width={15} height={15} style={{ verticalAlign: "-2px", marginRight: 6 }} />
          {error}
        </p>
      )}

      <div className="modal-actions" style={{ marginTop: 18 }}>
        <button type="button" className="ap-btn-outline" onClick={onClose} disabled={busy}>
          Close
        </button>
        {!job && (
          <button
            type="button"
            className="ap-btn-gold"
            onClick={() => void handlePublish()}
            disabled={busy || (!wantYT && !wantTT)}
          >
            <SendIcon width={16} height={16} />
            {busy ? "Publishing…" : "Publish Now"}
          </button>
        )}
      </div>
    </Modal>
  );
}
