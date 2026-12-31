import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Link2, Unlink, X } from "lucide-react";
import type { SocialAccount, SocialPlatformId } from "./types";

interface Props {
  account: SocialAccount | null;
  onClose: () => void;
  onSave: (platform: SocialPlatformId, handle: string, connected: boolean) => void;
}

export default function ConnectAccountModal({ account, onClose, onSave }: Props) {
  const [handle, setHandle] = useState("");

  useEffect(() => {
    if (account) {
      setHandle(account.handle || (account.id === "tiktok" ? "@vividly.vibe" : "@VividlyVibe"));
    }
  }, [account]);

  if (!account) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = handle.trim();
    if (!clean) return;
    const normalized = clean.startsWith("@") ? clean : `@${clean}`;
    onSave(account.id, normalized, true);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Connect ${account.name}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/10 bg-zinc-950 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/25 to-fuchsia-500/25 text-violet-300 ring-1 ring-violet-500/30">
              <Link2 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-100">
                {account.connected ? `Manage ${account.name}` : `Connect ${account.name}`}
              </h3>
              <p className="text-xs text-zinc-400">Link your handle for FacelessStudio auto-posting</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="fs-account-handle" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Account Handle
            </label>
            <input
              id="fs-account-handle"
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@yourhandle"
              className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/25"
              autoFocus
            />
          </div>

          <div className="rounded-xl border border-violet-500/20 bg-violet-500/10 px-3.5 py-2.5 text-xs text-violet-200">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-violet-400" />
              <span>Saved locally to your FacelessStudio workspace for instant queue syncing.</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            {account.connected ? (
              <button
                type="button"
                onClick={() => {
                  onSave(account.id, "", false);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-300 transition hover:bg-red-500/20"
              >
                <Unlink className="h-3.5 w-3.5" />
                Disconnect
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-white/10 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110"
              >
                {account.connected ? "Save Handle" : "Connect Account"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
