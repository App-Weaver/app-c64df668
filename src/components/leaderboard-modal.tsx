"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { SignOutButton } from "@/components/sign-out-button";
import { formatReadableDate } from "@/lib/date-utils";

export interface LeaderboardEntry {
  player_key: string;
  display_name: string;
  score: number;
  correct_count: number;
  total_questions: number;
  best_streak: number;
  duration_seconds: number;
  completed: boolean;
}

export interface ProfileState {
  authenticated: boolean;
  authConfigured: boolean;
  dbConfigured: boolean;
  user: {
    id: string;
    email: string;
    accountName: string;
    displayName: string;
  } | null;
}

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  localDateKey: string;
  initialTab?: "daily" | "classic";
  profile: ProfileState | null;
  guestId: string;
  guestName: string;
  onDisplayNameUpdated: (newName: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function LeaderboardModal({
  open,
  onClose,
  localDateKey,
  initialTab = "daily",
  profile,
  guestId,
  guestName,
  onDisplayNameUpdated,
}: LeaderboardModalProps) {
  const [tab, setTab] = useState<"daily" | "classic">(initialTab);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbConfigured, setDbConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const activeName = profile?.authenticated
    ? profile.user?.displayName ?? ""
    : guestName;

  const [nameInput, setNameInput] = useState(activeName);
  const [savingName, setSavingName] = useState(false);
  const [nameNotice, setNameNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const qs =
      tab === "daily"
        ? `mode=daily&date=${encodeURIComponent(localDateKey)}`
        : `mode=classic`;

    fetch(`/api/leaderboard?${qs}`, { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json()) as {
          dbConfigured?: boolean;
          entries?: LeaderboardEntry[];
          error?: string;
        };
        if (!active) return;
        if (!res.ok) {
          setError(data.error ?? "Could not load rankings.");
          setEntries([]);
        } else {
          setError(null);
          setDbConfigured(data.dbConfigured !== false);
          setEntries(Array.isArray(data.entries) ? data.entries : []);
        }
      })
      .catch(() => {
        if (!active) return;
        setError("Network error while loading leaderboard.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, tab, localDateKey, reloadTick]);

  const refreshBoard = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed || trimmed.length > 24) {
      setNameNotice("Use 1–24 characters.");
      return;
    }
    setSavingName(true);
    setNameNotice(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: trimmed,
          guestId: profile?.authenticated ? undefined : guestId,
        }),
      });
      const data = (await res.json()) as { displayName?: string; error?: string };
      if (!res.ok) {
        setNameNotice(data.error ?? "Could not save name.");
      } else {
        const saved = data.displayName ?? trimmed;
        onDisplayNameUpdated(saved);
        setNameNotice("Display name updated!");
        refreshBoard();
      }
    } catch {
      setNameNotice("Could not save display name.");
    } finally {
      setSavingName(false);
    }
  }

  if (!open) return null;

  const myPlayerKey = profile?.authenticated
    ? `user:${profile.user?.id ?? ""}`
    : `guest:${guestId}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Leaderboard and Display Name"
    >
      <div className="animate-panel-in flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#11182C] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="text-base font-bold text-white">Leaderboard &amp; Profile</h2>
            <p className="text-xs text-slate-400">
              {tab === "daily"
                ? `Daily 20 · ${formatReadableDate(localDateKey)} (Local)`
                : "All-Time Best Runs"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-800/70 text-slate-300 transition hover:bg-slate-700 hover:text-white"
            aria-label="Close leaderboard"
          >
            ✕
          </button>
        </div>

        {/* Display Name & Account Bar */}
        <div className="border-b border-slate-800 bg-slate-900/50 px-4 py-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">
              {profile?.authenticated
                ? `Signed in (${profile.user?.email})`
                : "Playing as Guest (no login needed)"}
            </span>
            {profile?.authenticated ? (
              <SignOutButton className="font-semibold text-rose-300 hover:underline" />
            ) : profile?.authConfigured ? (
              <Link href="/auth" className="font-semibold text-teal-300 hover:underline">
                Sign in
              </Link>
            ) : null}
          </div>
          <form onSubmit={(e) => void handleSaveName(e)} className="flex gap-2">
            <input
              type="text"
              maxLength={24}
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                setNameNotice(null);
              }}
              placeholder="Your leaderboard name..."
              aria-label="Display name"
              className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-950/80 px-3 text-sm text-white placeholder:text-slate-500 focus:border-teal-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingName}
              className="min-h-[44px] rounded-xl bg-teal-500 px-4 text-xs font-bold text-slate-950 transition hover:bg-teal-400 active:scale-95 disabled:opacity-50"
            >
              {savingName ? "Saving…" : "Save"}
            </button>
          </form>
          {nameNotice && <p className="mt-1.5 text-xs text-teal-300">{nameNotice}</p>}
        </div>

        {/* Mode tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-slate-800 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setTab("daily")}
            className={`min-h-[44px] rounded-xl text-xs font-bold transition ${
              tab === "daily"
                ? "bg-teal-500/20 text-teal-200 ring-1 ring-teal-400/40"
                : "bg-slate-800/50 text-slate-400 hover:text-slate-200"
            }`}
          >
            Daily 20 ({formatReadableDate(localDateKey)})
          </button>
          <button
            type="button"
            onClick={() => setTab("classic")}
            className={`min-h-[44px] rounded-xl text-xs font-bold transition ${
              tab === "classic"
                ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40"
                : "bg-slate-800/50 text-slate-400 hover:text-slate-200"
            }`}
          >
            All-Time Top
          </button>
        </div>

        {/* Rankings List */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {!dbConfigured ? (
            <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-center text-xs text-slate-400">
              Leaderboard database is not connected in this local environment yet. Scores are saved locally on your device.
            </p>
          ) : loading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-800/50" />
              ))}
            </div>
          ) : error ? (
            <p className="text-center text-xs text-rose-300">{error}</p>
          ) : entries.length === 0 ? (
            <p className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-center text-xs text-slate-400">
              No scores posted yet. Finish a run to claim #1!
            </p>
          ) : (
            <ol className="space-y-1.5">
              {entries.map((entry, idx) => {
                const isMe = entry.player_key === myPlayerKey;
                return (
                  <li
                    key={`${entry.player_key}-${idx}`}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm ${
                      isMe
                        ? "border-teal-400/50 bg-teal-500/15"
                        : "border-slate-800/90 bg-slate-900/50"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
                          idx === 0
                            ? "bg-amber-400 text-slate-950"
                            : idx === 1
                              ? "bg-slate-300 text-slate-950"
                              : idx === 2
                                ? "bg-amber-700 text-amber-100"
                                : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-white">
                          {entry.display_name}
                          {isMe && (
                            <span className="ml-1.5 text-[10px] font-bold text-teal-300 uppercase">
                              You
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {entry.correct_count}/20 · {formatDuration(Number(entry.duration_seconds) || 0)}
                          {entry.best_streak >= 3 ? ` · ${entry.best_streak}🔥` : ""}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-extrabold text-teal-300">
                      {Number(entry.score).toLocaleString()}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
