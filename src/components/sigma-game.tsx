"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DrawPad } from "@/components/draw-pad";
import { GeometryDiagram } from "@/components/geometry-diagram";
import { LeaderboardModal, type ProfileState } from "@/components/leaderboard-modal";
import { MathKeypad } from "@/components/math-keypad";
import { ParticleBurst, type BurstEvent } from "@/components/particle-burst";
import {
  formatReadableDate,
  getLocalDateKey,
  getMsUntilLocalMidnight,
} from "@/lib/date-utils";
import { createHubBridge } from "@/lib/hub-bridge";
import { checkMathAnswer } from "@/lib/math-evaluator";
import {
  computeMilestones,
  createDefaultMeta,
  getFeaturedMilestone,
  loadMetaProgress,
  saveMetaProgress,
  type MetaProgress,
} from "@/lib/meta-progress";
import {
  ALL_MODIFIERS,
  pickDraftOptions,
  type ModifierId,
  type RunModifier,
} from "@/lib/modifiers";
import {
  generateGauntlet,
  generatePracticeGauntlet,
  TOPIC_META,
  type MathQuestion,
  type MathTopic,
} from "@/lib/question-generator";
import {
  isSoundMuted,
  playCorrectSound,
  playStageClearSound,
  playToggleSound,
  playWrongSound,
  setSoundMuted,
} from "@/lib/sound";

type GameMode = "daily" | "classic";
type Screen = "home" | "playing" | "draft" | "summary";

interface QuestionOutcome {
  question: MathQuestion;
  userAnswer: string;
  correct: boolean;
  pointsEarned: number;
  overclocked: boolean;
  usedHint: boolean;
}

interface FeedbackState {
  correct: boolean;
  pointsDelta: number;
  userAnswer: string;
  question: MathQuestion;
  overclocked: boolean;
  streakProtected?: boolean;
}

const MAX_STARTING_SHIELDS = 3;

export function SigmaGame() {
  const [localDateKey, setLocalDateKey] = useState<string>(() => getLocalDateKey());
  const [midnightNotice, setMidnightNotice] = useState(false);

  const [meta, setMeta] = useState<MetaProgress>(() => createDefaultMeta());
  const [metaBeforeRun, setMetaBeforeRun] = useState<MetaProgress | null>(null);
  const [muted, setMuted] = useState(false);
  const [profile, setProfile] = useState<ProfileState | null>(null);

  const [screen, setScreen] = useState<Screen>("home");
  const [mode, setMode] = useState<GameMode>("daily");
  const [questions, setQuestions] = useState<MathQuestion[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [inputValue, setInputValue] = useState("");
  const [parseHint, setParseHint] = useState<string | null>(null);
  const [useNativeKeyboard, setUseNativeKeyboard] = useState(false);
  const [drawPadOpen, setDrawPadOpen] = useState(false);
  const [drawPadHasInk, setDrawPadHasInk] = useState(false);

  const [shields, setShields] = useState(MAX_STARTING_SHIELDS);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [overclock, setOverclock] = useState(false);
  const [hintRevealed, setHintRevealed] = useState(false);
  const [freeHints, setFreeHints] = useState(0);
  const [streakArmor, setStreakArmor] = useState(false);
  const [ownedMods, setOwnedMods] = useState<ModifierId[]>([]);
  const [draftOptions, setDraftOptions] = useState<RunModifier[]>([]);

  const [outcomes, setOutcomes] = useState<QuestionOutcome[]>([]);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [burst, setBurst] = useState<BurstEvent | null>(null);
  const [shaking, setShaking] = useState(false);
  const [hitFlash, setHitFlash] = useState(false);

  const [runStartMs, setRunStartMs] = useState(0);
  const [questionStartMs, setQuestionStartMs] = useState(0);
  const [runDurationSec, setRunDurationSec] = useState(0);
  const [runWon, setRunWon] = useState(false);

  // Leaderboard & Summary state
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardTab, setLeaderboardTab] = useState<GameMode>("daily");
  const [submitStatus, setSubmitStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [inlineGuestName, setInlineGuestName] = useState("");
  const [copiedShare, setCopiedShare] = useState(false);

  // AI Coach state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [aiError, setAiError] = useState<{ code?: string; message: string } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const autoAdvanceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bridgeRef = useRef<ReturnType<typeof createHubBridge> | null>(null);
  const recentPracticePromptsRef = useRef<string[]>([]);

  // Hydrate client-side meta, sound preference, profile, and hub bridge
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const loaded = loadMetaProgress();
      setMeta(loaded);
      setInlineGuestName(loaded.guestDisplayName);
      setMuted(isSoundMuted());
    });

    const bridge = createHubBridge();
    bridgeRef.current = bridge;

    fetch("/api/profile", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ProfileState | null) => {
        if (active && data) setProfile(data);
      })
      .catch(() => {});

    return () => {
      active = false;
      bridge.destroy();
      bridgeRef.current = null;
    };
  }, []);

  // Local-midnight rollover detection (on load, focus, visibilitychange, and timer)
  useEffect(() => {
    const checkRollover = () => {
      const current = getLocalDateKey();
      setLocalDateKey((prev) => {
        if (prev !== current) {
          setMidnightNotice(true);
          return current;
        }
        return prev;
      });
    };

    const scheduleTimer = () => {
      const ms = getMsUntilLocalMidnight();
      return setTimeout(() => {
        checkRollover();
      }, ms);
    };

    const timer = scheduleTimer();
    const onVis = () => {
      if (document.visibilityState === "visible") checkRollover();
    };
    window.addEventListener("focus", checkRollover);
    document.addEventListener("visibilitychange", onVis);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", checkRollover);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [localDateKey]);

  const currentQuestion = questions[qIndex] ?? null;

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceRef.current) {
      clearTimeout(autoAdvanceRef.current);
      autoAdvanceRef.current = null;
    }
  }, []);

  const submitScoreToServer = useCallback(
    async (
      runMode: GameMode,
      finalScore: number,
      correctCount: number,
      finalBestStreak: number,
      durationSec: number,
      completed: boolean,
      explicitName?: string,
    ) => {
      const chosenName =
        explicitName?.trim() ||
        (profile?.authenticated ? profile.user?.displayName : meta.guestDisplayName)?.trim();

      if (!profile?.authenticated && !chosenName) {
        setSubmitStatus("idle");
        return;
      }

      setSubmitStatus("saving");
      try {
        const res = await fetch("/api/leaderboard", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: runMode,
            puzzleDate: runMode === "daily" ? localDateKey : undefined,
            score: finalScore,
            correctCount,
            bestStreak: finalBestStreak,
            durationSeconds: durationSec,
            completed,
            guestId: profile?.authenticated ? undefined : meta.guestId,
            displayName: chosenName || undefined,
          }),
        });
        if (res.ok) {
          setSubmitStatus("saved");
        } else {
          setSubmitStatus("error");
        }
      } catch {
        setSubmitStatus("error");
      }
    },
    [profile, meta.guestDisplayName, meta.guestId, localDateKey],
  );

  const finishRun = useCallback(
    (
      finalOutcomes: QuestionOutcome[],
      finalScore: number,
      finalBestStreak: number,
      won: boolean,
    ) => {
      clearAutoAdvance();
      const durationSec = Math.max(1, Math.round((Date.now() - runStartMs) / 1000));
      setRunDurationSec(durationSec);
      setRunWon(won);

      const correctCount = finalOutcomes.filter((o) => o.correct).length;
      const overclockSolves = finalOutcomes.filter((o) => o.correct && o.overclocked).length;

      // Update persistent Meta Loop progress
      const prevMeta = loadMetaProgress();
      setMetaBeforeRun(prevMeta);

      const nextTopicSolves = { ...prevMeta.topicSolves };
      for (const o of finalOutcomes) {
        if (o.correct) {
          nextTopicSolves[o.question.topic] = (nextTopicSolves[o.question.topic] ?? 0) + 1;
        }
      }

      const nextDailyDates =
        mode === "daily" && !prevMeta.dailyDatesPlayed.includes(localDateKey)
          ? [...prevMeta.dailyDatesPlayed, localDateKey]
          : prevMeta.dailyDatesPlayed;

      const prevDailyBest = prevMeta.dailyCompletedScores[localDateKey];
      const nextDailyScores =
        mode === "daily"
          ? {
              ...prevMeta.dailyCompletedScores,
              [localDateKey]:
                !prevDailyBest || finalScore > prevDailyBest.score
                  ? { score: finalScore, correct: correctCount, completed: won }
                  : prevDailyBest,
            }
          : prevMeta.dailyCompletedScores;

      const updatedMeta: MetaProgress = {
        ...prevMeta,
        totalRuns: prevMeta.totalRuns + 1,
        totalSolved: prevMeta.totalSolved + correctCount,
        bestScore: Math.max(prevMeta.bestScore, finalScore),
        bestStreak: Math.max(prevMeta.bestStreak, finalBestStreak),
        perfectRuns: prevMeta.perfectRuns + (won && correctCount === 20 ? 1 : 0),
        overclockSolves: prevMeta.overclockSolves + overclockSolves,
        dailyDatesPlayed: nextDailyDates,
        topicSolves: nextTopicSolves,
        dailyCompletedScores: nextDailyScores,
      };

      saveMetaProgress(updatedMeta);
      setMeta(updatedMeta);
      setScreen("summary");
      setCopiedShare(false);

      if (won) {
        playStageClearSound();
      }

      if (mode === "daily") {
        void bridgeRef.current?.reportProgress({
          date: localDateKey,
          status: won ? "solved" : "in-progress",
          summaryNote: `${correctCount}/20 · ${finalScore.toLocaleString()} pts`,
          metrics: {
            score: finalScore,
            solveSeconds: durationSec,
            moves: correctCount,
            medal: correctCount === 20 ? "gold" : correctCount >= 15 ? "silver" : won ? "bronze" : undefined,
          },
          updatedAt: new Date().toISOString(),
        });
      }

      void bridgeRef.current?.notifyBreakPoint(won ? "round_complete" : "game_over");
      void submitScoreToServer(mode, finalScore, correctCount, finalBestStreak, durationSec, won);
    },
    [clearAutoAdvance, runStartMs, mode, localDateKey, submitScoreToServer],
  );

  const startRun = useCallback(
    (targetMode: GameMode) => {
      clearAutoAdvance();
      const dateNow = getLocalDateKey();
      setLocalDateKey(dateNow);
      setMidnightNotice(false);

      const seed =
        targetMode === "daily"
          ? `daily-${dateNow}`
          : `practice-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;

      let deck: MathQuestion[];
      if (targetMode === "daily") {
        deck = generateGauntlet(seed);
      } else {
        const dailyPrompts = generateGauntlet(`daily-${dateNow}`).map((q) => q.prompt);
        let storedPrev: string[] = [];
        if (typeof window !== "undefined") {
          try {
            const raw = window.sessionStorage.getItem("sigma20_last_practice_prompts");
            if (raw) {
              const parsed = JSON.parse(raw) as unknown;
              if (Array.isArray(parsed)) {
                storedPrev = parsed.filter((x): x is string => typeof x === "string");
              }
            }
          } catch {
            // ignore storage errors
          }
        }
        const exclude = new Set<string>([
          ...dailyPrompts,
          ...recentPracticePromptsRef.current,
          ...storedPrev,
        ]);
        deck = generatePracticeGauntlet(seed, exclude);
        const nextPrompts = deck.map((q) => q.prompt);
        recentPracticePromptsRef.current = nextPrompts;
        if (typeof window !== "undefined") {
          try {
            window.sessionStorage.setItem(
              "sigma20_last_practice_prompts",
              JSON.stringify(nextPrompts),
            );
          } catch {
            // ignore storage errors
          }
        }
      }
      setMode(targetMode);
      setQuestions(deck);
      setQIndex(0);
      setInputValue("");
      setParseHint(null);
      setShields(MAX_STARTING_SHIELDS);
      setScore(0);
      setStreak(0);
      setBestStreak(0);
      setOverclock(false);
      setHintRevealed(false);
      setFreeHints(0);
      setStreakArmor(false);
      setOwnedMods([]);
      setDraftOptions([]);
      setOutcomes([]);
      setFeedback(null);
      setAiExplanation(null);
      setAiError(null);
      setDrawPadOpen(false);
      setDrawPadHasInk(false);
      setSubmitStatus("idle");
      const now = Date.now();
      setRunStartMs(now);
      setQuestionStartMs(now);
      setScreen("playing");
      playToggleSound(true);
    },
    [clearAutoAdvance],
  );

  const advanceAfterFeedback = useCallback(
    (
      latestOutcomes: QuestionOutcome[],
      latestScore: number,
      latestBestStreak: number,
      latestShields: number,
    ) => {
      clearAutoAdvance();
      setFeedback(null);
      setAiExplanation(null);
      setAiError(null);
      setInputValue("");
      setParseHint(null);
      setOverclock(false);
      setHintRevealed(false);
      setDrawPadOpen(false);
      setDrawPadHasInk(false);

      if (latestShields <= 0) {
        finishRun(latestOutcomes, latestScore, latestBestStreak, false);
        return;
      }

      const nextIndex = qIndex + 1;
      if (nextIndex >= questions.length) {
        finishRun(latestOutcomes, latestScore, latestBestStreak, true);
        return;
      }

      // After Q4, Q8, Q12, Q16 (between each of the 5 stages): trigger tactical Mod Draft!
      if (nextIndex === 4 || nextIndex === 8 || nextIndex === 12 || nextIndex === 16) {
        playStageClearSound();
        const opts = pickDraftOptions(
          Date.now() + nextIndex * 97,
          ownedMods,
          latestShields,
        );
        setDraftOptions(opts);
        setQIndex(nextIndex);
        setScreen("draft");
        return;
      }

      setQIndex(nextIndex);
      setQuestionStartMs(Date.now());
    },
    [clearAutoAdvance, finishRun, qIndex, questions.length, ownedMods],
  );

  const handleSubmit = useCallback(() => {
    if (screen !== "playing" || !currentQuestion || feedback) return;

    const grade = checkMathAnswer(
      inputValue,
      currentQuestion.expectedAnswer,
      currentQuestion.answerType,
    );

    if (grade.parseError) {
      setParseHint(grade.parseError);
      setShaking(true);
      setTimeout(() => setShaking(false), 320);
      return;
    }

    setParseHint(null);
    const elapsedSec = (Date.now() - questionStartMs) / 1000;

    if (grade.correct) {
      const nextStreak = streak + 1;
      const nextBestStreak = Math.max(bestStreak, nextStreak);

      let base = currentQuestion.basePoints;
      if (
        ownedMods.includes("calculus_amp") &&
        (currentQuestion.topic === "linear" || currentQuestion.topic === "calculus")
      ) {
        base = Math.round(base * 1.4);
      }

      const speedCap = Math.max(0, Math.round(Math.max(0, 22 - elapsedSec) * 4));
      const speedBonus = ownedMods.includes("speed_surge")
        ? Math.round(speedCap * 1.5)
        : speedCap;
      const streakBonus = Math.min(200, (nextStreak - 1) * 25);
      const precisionBonus =
        ownedMods.includes("precision_core") && !hintRevealed ? 90 : 0;

      let total = base + speedBonus + streakBonus + precisionBonus;
      if (hintRevealed && freeHints === 0) {
        total = Math.round(total * 0.7);
      }
      if (overclock) {
        total *= 2;
      }

      const nextScore = score + total;
      const outcome: QuestionOutcome = {
        question: currentQuestion,
        userAnswer: inputValue.trim(),
        correct: true,
        pointsEarned: total,
        overclocked: overclock,
        usedHint: hintRevealed,
      };
      const nextOutcomes = [...outcomes, outcome];

      setStreak(nextStreak);
      setBestStreak(nextBestStreak);
      setScore(nextScore);
      setOutcomes(nextOutcomes);

      // Tactile juice: hit-stop flash + particle burst + ascending chime
      setHitFlash(true);
      setTimeout(() => setHitFlash(false), 55);
      setBurst({
        id: Date.now(),
        color: overclock ? "#F59E0B" : TOPIC_META[currentQuestion.topic].hex,
        label: `+${total}${overclock ? " · 2×!" : nextStreak >= 3 ? ` · ${nextStreak}🔥` : ""}`,
      });
      playCorrectSound(nextStreak, overclock);

      setFeedback({
        correct: true,
        pointsDelta: total,
        userAnswer: inputValue.trim(),
        question: currentQuestion,
        overclocked: overclock,
      });

      autoAdvanceRef.current = setTimeout(() => {
        advanceAfterFeedback(nextOutcomes, nextScore, nextBestStreak, shields);
      }, 900);
    } else {
      // Wrong answer: clear failure feedback + shake + shield loss
      const nextShields = Math.max(0, shields - 1);
      const penalty = overclock ? Math.min(score, 150) : 0;
      const nextScore = Math.max(0, score - penalty);

      let nextStreak = 0;
      let streakProtected = false;
      if (streakArmor && !overclock && streak > 0) {
        nextStreak = streak;
        streakProtected = true;
        setStreakArmor(false);
      }

      const outcome: QuestionOutcome = {
        question: currentQuestion,
        userAnswer: inputValue.trim(),
        correct: false,
        pointsEarned: -penalty,
        overclocked: overclock,
        usedHint: hintRevealed,
      };
      const nextOutcomes = [...outcomes, outcome];

      setShields(nextShields);
      setScore(nextScore);
      setStreak(nextStreak);
      setOutcomes(nextOutcomes);
      setShaking(true);
      setTimeout(() => setShaking(false), 380);
      playWrongSound();

      setFeedback({
        correct: false,
        pointsDelta: -penalty,
        userAnswer: inputValue.trim(),
        question: currentQuestion,
        overclocked: overclock,
        streakProtected,
      });
    }
  }, [
    screen,
    currentQuestion,
    feedback,
    inputValue,
    questionStartMs,
    streak,
    bestStreak,
    ownedMods,
    hintRevealed,
    freeHints,
    overclock,
    score,
    outcomes,
    shields,
    streakArmor,
    advanceAfterFeedback,
  ]);

  // Global keyboard support so desktop players fly through questions with physical keyboard
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (leaderboardOpen || drawPadOpen) return;
      if (screen !== "playing") return;

      if (feedback) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          advanceAfterFeedback(outcomes, score, bestStreak, shields);
        }
        return;
      }

      if (e.key === "Enter") {
        e.preventDefault();
        handleSubmit();
        return;
      }

      // If input isn't focused, capture direct math keystrokes smoothly
      if (document.activeElement !== inputRef.current) {
        if (e.key === "Backspace") {
          e.preventDefault();
          setInputValue((prev) => prev.slice(0, -1));
          setParseHint(null);
        } else if (
          e.key.length === 1 &&
          /[0-9a-zA-Z+\-*/^().,]/.test(e.key) &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey
        ) {
          e.preventDefault();
          setInputValue((prev) => (prev.length < 36 ? prev + e.key : prev));
          setParseHint(null);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    leaderboardOpen,
    drawPadOpen,
    screen,
    feedback,
    advanceAfterFeedback,
    outcomes,
    score,
    bestStreak,
    shields,
    handleSubmit,
  ]);

  const handlePickModifier = useCallback((mod: RunModifier) => {
    playToggleSound(true);
    if (mod.id === "shield_forge") {
      setShields((s) => Math.min(4, s + 1));
    } else if (mod.id === "hint_lens") {
      setFreeHints((h) => h + 2);
    } else if (mod.id === "streak_armor") {
      setStreakArmor(true);
    }
    setOwnedMods((prev) => (prev.includes(mod.id) ? prev : [...prev, mod.id]));
    setDraftOptions([]);
    setQuestionStartMs(Date.now());
    setScreen("playing");
  }, []);

  function handleRevealHint() {
    if (hintRevealed) return;
    playToggleSound(true);
    if (freeHints > 0) {
      setFreeHints((h) => Math.max(0, h - 1));
    }
    setHintRevealed(true);
  }

  async function handleAskAiCoach(q: MathQuestion, userAns: string) {
    setAiLoading(true);
    setAiExplanation(null);
    setAiError(null);
    try {
      const res = await fetch("/api/ai-explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: TOPIC_META[q.topic].label,
          prompt: q.prompt,
          userAnswer: userAns,
          expectedAnswer: q.displayAnswer,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        output?: string;
        code?: string;
        message?: string;
      };
      if (data.ok && typeof data.output === "string") {
        setAiExplanation(data.output);
      } else {
        setAiError({
          code: data.code,
          message: data.message ?? "AI Coach is unavailable right now.",
        });
      }
    } catch {
      setAiError({ message: "Could not reach AI Coach right now." });
    } finally {
      setAiLoading(false);
    }
  }

  function handleToggleMute() {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
    if (!next) playToggleSound(true);
  }

  function handleDisplayNameUpdated(newName: string) {
    if (profile?.authenticated && profile.user) {
      setProfile({
        ...profile,
        user: { ...profile.user, displayName: newName },
      });
    } else {
      const updated = { ...meta, guestDisplayName: newName };
      saveMetaProgress(updated);
      setMeta(updated);
      setInlineGuestName(newName);
    }
  }

  async function handleInlineGuestSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = inlineGuestName.trim();
    if (!trimmed) return;
    handleDisplayNameUpdated(trimmed);
    const correctCount = outcomes.filter((o) => o.correct).length;
    await submitScoreToServer(
      mode,
      score,
      correctCount,
      bestStreak,
      runDurationSec,
      runWon,
      trimmed,
    );
  }

  function handleCopyShare() {
    const correctCount = outcomes.filter((o) => o.correct).length;
    const grid = questions
      .map((_, i) => {
        const o = outcomes[i];
        if (!o) return "⬛";
        return o.correct ? (o.overclocked ? "🟨" : "🟩") : "🟥";
      })
      .reduce<string[]>((rows, cell, idx) => {
        const rowIdx = Math.floor(idx / 4);
        rows[rowIdx] = (rows[rowIdx] ?? "") + cell;
        return rows;
      }, [])
      .join("\n");

    const title =
      mode === "daily"
        ? `Sigma 20 · Daily ${localDateKey}`
        : `Sigma 20 · Practice 20`;
    const text = `${title}\n${correctCount}/20 · ${score.toLocaleString()} pts · ${bestStreak}🔥\n${grid}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2200);
      });
    }
  }

  const milestones = useMemo(() => computeMilestones(meta), [meta]);
  const unlockedCount = milestones.filter((m) => m.unlocked).length;
  const featuredMilestone = useMemo(
    () => (metaBeforeRun ? getFeaturedMilestone(metaBeforeRun, meta) : null),
    [metaBeforeRun, meta],
  );
  const todayDailyRecord = meta.dailyCompletedScores[localDateKey];

  const domainBreakdown = useMemo(() => {
    const topics: MathTopic[] = ["algebra", "geometry", "statistics", "linear", "calculus"];
    return topics.map((t) => {
      const list = outcomes.filter((o) => o.question.topic === t);
      const solved = list.filter((o) => o.correct).length;
      return { topic: t, solved, attempted: list.length };
    });
  }, [outcomes]);

  const fatalOutcome = useMemo(
    () => (!runWon ? [...outcomes].reverse().find((o) => !o.correct) ?? null : null),
    [runWon, outcomes],
  );

  return (
    <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-md flex-col bg-[#0B1020] text-slate-100 sm:my-4 sm:min-h-[760px] sm:rounded-3xl sm:border sm:border-slate-800/90 sm:shadow-2xl">
      {/* Local-midnight rollover notification */}
      {midnightNotice && (
        <div className="animate-notice-in flex items-center justify-between border-b border-teal-400/30 bg-teal-500/15 px-4 py-2 text-xs text-teal-200">
          <span>New Daily 20 ({formatReadableDate(localDateKey)}) is live!</span>
          <button
            type="button"
            onClick={() => startRun("daily")}
            className="rounded-lg bg-teal-400 px-2.5 py-1 font-bold text-slate-950"
          >
            Play Now
          </button>
        </div>
      )}

      {/* ---------------- HOME / 1-TAP LAUNCH SCREEN ---------------- */}
      {screen === "home" && (
        <main className="flex flex-1 flex-col justify-between p-5">
          {/* Top utility row */}
          <header className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500 font-mono text-xl font-black text-slate-950 shadow-lg shadow-teal-500/25">
                Σ
              </div>
              <div>
                <h1 className="text-lg leading-tight font-extrabold tracking-tight text-white">
                  Sigma 20
                </h1>
                <p className="text-[11px] font-medium text-slate-400">
                  20-Question Free-Form Math Gauntlet
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? "Unmute sound" : "Mute sound"}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-base text-slate-300 transition hover:border-slate-700 hover:text-white active:scale-95"
              >
                {muted ? "🔇" : "🔊"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeaderboardTab("daily");
                  setLeaderboardOpen(true);
                }}
                aria-label="Open Leaderboard"
                className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 text-xs font-bold text-slate-200 transition hover:border-teal-400/40 hover:text-teal-200 active:scale-95"
              >
                🏆 Ranks
              </button>
            </div>
          </header>

          {/* Centerpiece Gauntlet Visual */}
          <section className="my-4 space-y-4">
            <div className="rounded-2xl border border-slate-800/90 bg-[#12192E] p-4 shadow-inner">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  5 Escalating Tiers · 20 Questions
                </span>
                <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-teal-300">
                  3 Shields
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(["algebra", "geometry", "statistics", "linear", "calculus"] as MathTopic[]).map((t, i) => {
                  const info = TOPIC_META[t];
                  return (
                    <div
                      key={t}
                      className={`rounded-xl border px-3 py-2 ${info.bg} ${info.border} ${
                        i === 4 ? "col-span-2" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-extrabold ${info.color}`}>
                          {info.label}
                        </span>
                        <span className="font-mono text-[10px] font-bold text-slate-400">
                          Q{i * 4 + 1}–{i * 4 + 4}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-300/80">
                        {meta.topicSolves[t]} solved
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Compact Meta Progress Strip */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 px-2 py-2.5">
                <p className="font-mono text-base font-extrabold text-white">
                  {meta.bestScore.toLocaleString()}
                </p>
                <p className="text-[10px] font-semibold text-slate-400 uppercase">Best Score</p>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 px-2 py-2.5">
                <p className="font-mono text-base font-extrabold text-teal-300">
                  {meta.totalSolved}
                </p>
                <p className="text-[10px] font-semibold text-slate-400 uppercase">Solved</p>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 px-2 py-2.5">
                <p className="font-mono text-base font-extrabold text-amber-300">
                  {unlockedCount}/{milestones.length}
                </p>
                <p className="text-[10px] font-semibold text-slate-400 uppercase">Mastery</p>
              </div>
            </div>
          </section>

          {/* Bottom Thumb Zone: 1-Tap Play Actions */}
          <section className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={() => startRun("daily")}
              className="group flex min-h-[60px] w-full items-center justify-between rounded-2xl bg-teal-500 px-5 py-3 text-left text-slate-950 shadow-xl shadow-teal-500/25 transition hover:bg-teal-400 active:scale-[0.98]"
            >
              <div>
                <p className="text-base font-black tracking-tight">
                  Play Daily 20 · {formatReadableDate(localDateKey)}
                </p>
                <p className="text-xs font-semibold text-slate-900/80">
                  {todayDailyRecord
                    ? `Today's best: ${todayDailyRecord.correct}/20 · ${todayDailyRecord.score.toLocaleString()} pts`
                    : "Same 20-question seed for everyone today"}
                </p>
              </div>
              <span className="text-xl font-black transition-transform group-hover:translate-x-0.5">
                →
              </span>
            </button>

            <button
              type="button"
              onClick={() => startRun("classic")}
              className="flex min-h-[54px] w-full items-center justify-between rounded-2xl border border-slate-700/90 bg-slate-900/90 px-5 py-3 text-left text-white transition hover:border-sky-400/60 hover:bg-slate-800/90 active:scale-[0.98]"
            >
              <div>
                <p className="text-sm font-extrabold">Practice 20 (Random Round)</p>
                <p className="text-[11px] text-slate-400">
                  20 random questions · different from Daily · fresh every round
                </p>
              </div>
              <span className="rounded-lg bg-sky-500/15 px-2 py-1 font-mono text-[11px] font-bold text-sky-300">
                PRACTICE
              </span>
            </button>

            <div className="flex items-center justify-between pt-1 text-xs text-slate-400">
              <button
                type="button"
                onClick={() => {
                  setLeaderboardTab("daily");
                  setLeaderboardOpen(true);
                }}
                className="min-h-[44px] px-1 font-semibold text-slate-300 hover:text-white"
              >
                {profile?.authenticated
                  ? `👤 ${profile.user?.displayName}`
                  : meta.guestDisplayName
                    ? `👤 ${meta.guestDisplayName} (Guest)`
                    : "Set Leaderboard Name"}
              </button>
              {!profile?.authenticated && profile?.authConfigured && (
                <Link
                  href="/auth"
                  className="flex min-h-[44px] items-center px-1 font-semibold text-teal-300 hover:underline"
                >
                  Sign in / Sync →
                </Link>
              )}
            </div>
          </section>
        </main>
      )}

      {/* ---------------- ACTIVE GAMEPLAY SCREEN ---------------- */}
      {screen === "playing" && currentQuestion && (
        <main
          className={`relative flex flex-1 flex-col justify-between p-4 ${
            shaking ? "animate-shake" : ""
          } ${hitFlash ? "bg-teal-500/10" : ""}`}
        >
          <ParticleBurst burst={burst} />

          {/* Top Compact HUD */}
          <header className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    clearAutoAdvance();
                    setScreen("home");
                  }}
                  aria-label="Return to menu"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-sm text-slate-300 transition hover:text-white active:scale-95"
                >
                  ←
                </button>
                <span
                  className={`rounded-lg border px-2 py-1 font-mono text-[10px] font-extrabold tracking-wider uppercase ${
                    mode === "daily"
                      ? "border-teal-400/35 bg-teal-500/15 text-teal-300"
                      : "border-sky-400/35 bg-sky-500/15 text-sky-300"
                  }`}
                >
                  {mode === "daily" ? "Daily" : "Practice"}
                </span>
              </div>

              {/* Shields */}
              <div className="flex items-center gap-1" aria-label={`${shields} shields remaining`}>
                {Array.from({ length: Math.max(MAX_STARTING_SHIELDS, shields) }).map((_, i) => (
                  <span
                    key={i}
                    className={`text-base transition-all duration-200 ${
                      i < shields ? "scale-100 opacity-100" : "scale-75 opacity-20 grayscale"
                    }`}
                  >
                    🛡️
                  </span>
                ))}
              </div>

              {/* Score & Mute */}
              <div className="flex items-center gap-1.5">
                <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-right">
                  <p className="font-mono text-sm leading-none font-extrabold text-teal-300">
                    {score.toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? "Unmute" : "Mute"}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-sm text-slate-300"
                >
                  {muted ? "🔇" : "🔊"}
                </button>
              </div>
            </div>

            {/* 20-Segment Color-Coded Progress Strip */}
            <div className="grid grid-cols-20 gap-0.5" aria-label={`Question ${qIndex + 1} of 20`}>
              {questions.map((q, idx) => {
                const outcome = outcomes[idx];
                const isCurrent = idx === qIndex;
                let barColor = "bg-slate-800";
                if (outcome) {
                  barColor = outcome.correct ? "bg-teal-400" : "bg-rose-500";
                } else if (isCurrent) {
                  barColor =
                    q.topic === "algebra"
                      ? "bg-sky-400"
                      : q.topic === "geometry"
                        ? "bg-emerald-400"
                        : q.topic === "statistics"
                          ? "bg-fuchsia-400"
                          : q.topic === "linear"
                            ? "bg-amber-400"
                            : "bg-violet-400";
                }
                return (
                  <div
                    key={q.id}
                    className={`h-1.5 rounded-full transition-all duration-200 ${barColor} ${
                      isCurrent ? "scale-y-125 shadow-sm" : ""
                    }`}
                  />
                );
              })}
            </div>
          </header>

          {/* Middle Question Stage */}
          <section className="my-3 flex flex-1 flex-col justify-center">
            <div
              key={currentQuestion.id}
              className="animate-card-in rounded-2xl border border-slate-800 bg-[#12192E] p-4 shadow-lg"
            >
              {/* Tier & Streak Header */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-lg border px-2 py-0.5 text-[11px] font-extrabold ${TOPIC_META[currentQuestion.topic].bg} ${TOPIC_META[currentQuestion.topic].border} ${TOPIC_META[currentQuestion.topic].color}`}
                  >
                    {currentQuestion.tierLabel}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-400">
                    Q{currentQuestion.index}/20
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {streak >= 2 && (
                    <span className="animate-pop rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-xs font-extrabold text-amber-300">
                      {streak}🔥
                    </span>
                  )}
                  {streakArmor && (
                    <span
                      title="Streak Armor active"
                      className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-300"
                    >
                      ARMOR
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      playToggleSound(true);
                      setDrawPadOpen(true);
                    }}
                    disabled={Boolean(feedback)}
                    aria-label="Open scratchpad draw pad"
                    className="relative flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-bold text-slate-200 transition hover:border-teal-400/50 hover:text-teal-200 active:scale-95 disabled:opacity-45"
                  >
                    <span>✎ Pad</span>
                    {drawPadHasInk && (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-teal-400"
                      />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleRevealHint}
                    disabled={hintRevealed || Boolean(feedback)}
                    className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-bold text-slate-300 transition hover:border-teal-400/50 hover:text-teal-200 disabled:opacity-45"
                  >
                    {hintRevealed
                      ? "Hint Shown"
                      : freeHints > 0
                        ? `Hint (${freeHints} Free)`
                        : "Hint (−30%)"}
                  </button>
                </div>
              </div>

              {/* Optional Blueprint Geometry/Graph Diagram */}
              {currentQuestion.diagram && (
                <div className="mb-3 rounded-xl border border-slate-800/90 bg-slate-950/60 py-2">
                  <GeometryDiagram diagram={currentQuestion.diagram} />
                </div>
              )}

              {/* Question Prompt */}
              <p className="whitespace-pre-line text-lg leading-snug font-bold text-white sm:text-xl">
                {currentQuestion.prompt}
              </p>
              {currentQuestion.subprompt && (
                <p className="mt-1 text-xs font-medium text-slate-400">
                  {currentQuestion.subprompt}
                </p>
              )}

              {/* Formula Hint Box */}
              {hintRevealed && (
                <div className="animate-notice-in mt-3 rounded-xl border border-teal-400/30 bg-teal-500/10 px-3 py-2 text-xs text-teal-200">
                  <span className="font-bold">Formula: </span>
                  {currentQuestion.hint}
                </div>
              )}

              {/* Free-Form Answer Input Field */}
              <div className="mt-4">
                <div
                  className={`flex items-center gap-2 rounded-xl border-2 bg-slate-950/90 px-3 py-2 transition-colors ${
                    feedback
                      ? feedback.correct
                        ? "border-teal-400 bg-teal-500/10"
                        : "border-rose-500 bg-rose-500/10"
                      : overclock
                        ? "border-amber-400/80 shadow-[0_0_16px_rgba(245,158,11,0.18)]"
                        : "border-slate-700 focus-within:border-teal-400"
                  }`}
                >
                  <input
                    ref={inputRef}
                    type="text"
                    inputMode={useNativeKeyboard ? "text" : "none"}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    disabled={Boolean(feedback)}
                    value={inputValue}
                    onChange={(e) => {
                      setInputValue(e.target.value);
                      setParseHint(null);
                    }}
                    placeholder={currentQuestion.placeholder}
                    aria-label="Your free-form math answer"
                    className="min-h-[36px] w-full bg-transparent font-mono text-lg font-bold text-white placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:text-slate-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setUseNativeKeyboard((v) => !v);
                      setTimeout(() => inputRef.current?.focus(), 20);
                    }}
                    title={useNativeKeyboard ? "Use built-in math pad" : "Use device keyboard"}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-xs transition ${
                      useNativeKeyboard
                        ? "border-teal-400/50 bg-teal-500/20 text-teal-200"
                        : "border-slate-700 bg-slate-800/80 text-slate-400 hover:text-white"
                    }`}
                  >
                    ⌨
                  </button>
                </div>
                {parseHint && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-amber-300">
                    {parseHint}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Bottom Thumb Zone: Feedback Card OR Custom Math Keypad */}
          <section className="pt-1">
            {feedback ? (
              <div
                className={`animate-panel-in space-y-3 rounded-2xl border p-4 ${
                  feedback.correct
                    ? "border-teal-400/40 bg-teal-500/12"
                    : "border-rose-500/45 bg-rose-500/12"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p
                      className={`text-sm font-black ${
                        feedback.correct ? "text-teal-300" : "text-rose-300"
                      }`}
                    >
                      {feedback.correct
                        ? `Correct! +${feedback.pointsDelta} pts`
                        : shields === 0
                          ? "Shields Depleted — Run Over"
                          : `Missed! −1 Shield${feedback.pointsDelta < 0 ? ` · ${feedback.pointsDelta} pts` : ""}`}
                    </p>
                    {!feedback.correct && (
                      <p className="mt-0.5 text-xs text-slate-300">
                        You entered{" "}
                        <span className="font-mono font-bold text-rose-200">
                          {feedback.userAnswer}
                        </span>{" "}
                        · Exact:{" "}
                        <span className="font-mono font-bold text-teal-300">
                          {feedback.question.displayAnswer}
                        </span>
                      </p>
                    )}
                    {feedback.streakProtected && (
                      <p className="mt-0.5 text-[11px] font-semibold text-sky-300">
                        Streak Armor preserved your {streak}🔥 streak!
                      </p>
                    )}
                  </div>
                </div>

                {/* Readable failure / solution breakdown */}
                {!feedback.correct && (
                  <div className="space-y-2 rounded-xl bg-slate-950/70 p-3 text-xs text-slate-200">
                    {feedback.question.solutionSteps.map((step, i) => (
                      <p key={i} className="font-mono text-[12px] leading-relaxed">
                        {i + 1}. {step}
                      </p>
                    ))}

                    <div className="pt-1">
                      {!aiExplanation && !aiError && (
                        <button
                          type="button"
                          disabled={aiLoading}
                          onClick={() =>
                            void handleAskAiCoach(feedback.question, feedback.userAnswer)
                          }
                          className="rounded-lg border border-violet-400/40 bg-violet-500/15 px-3 py-1.5 text-[11px] font-bold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-50"
                        >
                          {aiLoading ? "AI Coach thinking…" : "✨ Ask AI Math Coach"}
                        </button>
                      )}
                      {aiExplanation && (
                        <p className="whitespace-pre-line rounded-lg border border-violet-400/30 bg-violet-500/10 p-2.5 text-xs leading-relaxed text-violet-100">
                          {aiExplanation}
                        </p>
                      )}
                      {aiError && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-2 text-[11px] text-slate-300">
                          <span>{aiError.message}</span>
                          {aiError.code === "unauthenticated" && profile?.authConfigured && (
                            <Link
                              href="/auth"
                              className="shrink-0 font-bold text-teal-300 hover:underline"
                            >
                              Sign in
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => advanceAfterFeedback(outcomes, score, bestStreak, shields)}
                  className="min-h-[50px] w-full rounded-xl bg-white text-sm font-extrabold text-slate-950 transition hover:bg-slate-200 active:scale-[0.98]"
                >
                  {feedback.correct
                    ? "Continue →"
                    : shields === 0
                      ? "See Run Breakdown →"
                      : "Next Question →"}
                </button>
              </div>
            ) : (
              <MathKeypad
                answerType={currentQuestion.answerType}
                onInsert={(tok) => {
                  setInputValue((prev) => (prev.length < 36 ? prev + tok : prev));
                  setParseHint(null);
                }}
                onBackspace={() => {
                  setInputValue((prev) => prev.slice(0, -1));
                  setParseHint(null);
                }}
                onClear={() => {
                  setInputValue("");
                  setParseHint(null);
                }}
                onSubmit={handleSubmit}
                canSubmit={inputValue.trim().length > 0}
                overclock={overclock}
                onToggleOverclock={() => {
                  const next = !overclock;
                  setOverclock(next);
                  playToggleSound(next);
                }}
              />
            )}
          </section>
        </main>
      )}

      {/* ---------------- MID-RUN STAGE CLEAR MOD DRAFT ---------------- */}
      {screen === "draft" && (
        <main className="flex flex-1 flex-col justify-between p-5">
          <div className="pt-4 text-center">
            <span className="inline-block rounded-full bg-teal-500/20 px-3 py-1 text-xs font-extrabold text-teal-300">
              STAGE CLEAR · {qIndex}/20 SOLVED
            </span>
            <h2 className="mt-3 text-2xl font-black tracking-tight text-white">
              Draft 1 Tactical Mod
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Next up:{" "}
              <span className="font-bold text-slate-200">
                {questions[qIndex]?.tierLabel ?? "Next Stage"}
              </span>
            </p>
          </div>

          <div className="my-6 space-y-3">
            {draftOptions.map((mod) => (
              <button
                key={mod.id}
                type="button"
                onClick={() => handlePickModifier(mod)}
                className="animate-card-in flex min-h-[76px] w-full items-center justify-between gap-3 rounded-2xl border border-slate-700/90 bg-[#131C34] p-4 text-left transition hover:border-teal-400 hover:bg-slate-800/90 active:scale-[0.98]"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-white">{mod.name}</span>
                    <span className="rounded-md bg-teal-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-teal-300">
                      {mod.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300">{mod.description}</p>
                </div>
                <span className="text-lg font-bold text-teal-300">+</span>
              </button>
            ))}
          </div>

          <div className="text-center text-xs text-slate-500">
            Active Mods:{" "}
            {ownedMods.length === 0
              ? "None yet"
              : ownedMods
                  .map((id) => ALL_MODIFIERS.find((m) => m.id === id)?.name)
                  .filter(Boolean)
                  .join(" · ")}
          </div>
        </main>
      )}

      {/* ---------------- END-OF-RUN SUMMARY SCREEN ---------------- */}
      {screen === "summary" && (
        <main className="flex flex-1 flex-col justify-between gap-4 p-5">
          <div className="space-y-4">
            {/* Verdict Header */}
            <div className="animate-card-in rounded-2xl border border-slate-800 bg-[#12192E] p-4 text-center">
              <span
                className={`inline-block rounded-full px-3 py-1 text-xs font-extrabold ${
                  runWon
                    ? "bg-teal-500/20 text-teal-300"
                    : "bg-rose-500/20 text-rose-300"
                }`}
              >
                {runWon
                  ? "GAUNTLET CLEARED · 20 QUESTIONS"
                  : `SHIELDS DEPLETED AT Q${outcomes.length}/20`}
              </span>
              <p className="mt-2 font-mono text-4xl font-black tracking-tight text-white">
                {score.toLocaleString()}
              </p>
              <p className="text-xs font-semibold text-slate-400">
                {outcomes.filter((o) => o.correct).length}/20 Correct · Best Streak {bestStreak}🔥 ·{" "}
                {Math.floor(runDurationSec / 60)}:{String(runDurationSec % 60).padStart(2, "0")}
              </p>

              {/* 5 Domain Breakdown Bars */}
              <div className="mt-4 grid grid-cols-5 gap-1.5">
                {domainBreakdown.map((d) => {
                  const info = TOPIC_META[d.topic];
                  return (
                    <div
                      key={d.topic}
                      className={`rounded-xl border px-1 py-2 ${info.bg} ${info.border}`}
                    >
                      <p className={`text-[10px] font-extrabold ${info.color}`}>{info.short}</p>
                      <p className="font-mono text-sm font-black text-white">
                        {d.solved}/{d.attempted || 4}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Readable Failure Cause (if run ended early) */}
            {fatalOutcome && (
              <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs">
                <p className="font-extrabold text-rose-300">
                  Final Bottleneck · Q{fatalOutcome.question.index} ({TOPIC_META[fatalOutcome.question.topic].label})
                </p>
                <p className="mt-1 font-medium text-slate-200">{fatalOutcome.question.prompt}</p>
                <p className="mt-1 text-slate-300">
                  Yours: <span className="font-mono text-rose-200">{fatalOutcome.userAnswer}</span>{" "}
                  · Exact:{" "}
                  <span className="font-mono font-bold text-teal-300">
                    {fatalOutcome.question.displayAnswer}
                  </span>
                </p>
              </div>
            )}

            {/* Unfinished Momentum: Single Closest Upcoming / Newly Unlocked Milestone */}
            {featuredMilestone && (
              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-amber-200">
                    {featuredMilestone.justUnlocked
                      ? `🏆 Unlocked: ${featuredMilestone.milestone.title}!`
                      : `Next Unlock: ${featuredMilestone.milestone.title}`}
                  </span>
                  <span className="font-mono font-bold text-amber-300">
                    {Math.min(
                      featuredMilestone.milestone.current,
                      featuredMilestone.milestone.target,
                    )}
                    /{featuredMilestone.milestone.target}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  {featuredMilestone.milestone.description}
                </p>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-900">
                  <div
                    className="h-full rounded-full bg-amber-400 transition-all duration-500"
                    style={{ width: `${Math.round(featuredMilestone.milestone.progress * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Inline Guest Leaderboard Name Entry (No Login Required!) */}
            {!profile?.authenticated && submitStatus !== "saved" && (
              <form
                onSubmit={(e) => void handleInlineGuestSubmit(e)}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3"
              >
                <p className="mb-2 text-xs font-bold text-slate-300">
                  Post to {mode === "daily" ? "Daily 20" : "All-Time"} Leaderboard (no login required)
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={24}
                    value={inlineGuestName}
                    onChange={(e) => setInlineGuestName(e.target.value)}
                    placeholder="Enter display name..."
                    aria-label="Leaderboard display name"
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white placeholder:text-slate-500 focus:border-teal-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submitStatus === "saving" || !inlineGuestName.trim()}
                    className="min-h-[44px] rounded-xl bg-teal-500 px-4 text-xs font-extrabold text-slate-950 transition hover:bg-teal-400 active:scale-95 disabled:opacity-50"
                  >
                    {submitStatus === "saving" ? "Posting…" : "Post"}
                  </button>
                </div>
              </form>
            )}

            {submitStatus === "saved" && (
              <div className="flex items-center justify-between rounded-xl border border-teal-400/30 bg-teal-500/10 px-3.5 py-2.5 text-xs text-teal-200">
                <span>Score posted to leaderboard!</span>
                <button
                  type="button"
                  onClick={() => {
                    setLeaderboardTab(mode);
                    setLeaderboardOpen(true);
                  }}
                  className="font-extrabold underline"
                >
                  View Ranks
                </button>
              </div>
            )}
          </div>

          {/* Bottom Thumb Zone: 1-Tap Instant Play Again + Share + Ranks */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => startRun("classic")}
              className="min-h-[56px] w-full rounded-2xl bg-teal-500 text-base font-black text-slate-950 shadow-xl shadow-teal-500/25 transition hover:bg-teal-400 active:scale-[0.98]"
            >
              {mode === "daily"
                ? "Play Practice 20 (Fresh Random) ↻"
                : "New Practice Round (20 Fresh) ↻"}
            </button>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleCopyShare}
                className="min-h-[46px] rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-slate-200 transition hover:border-slate-500 active:scale-95"
              >
                {copiedShare ? "Copied ✓" : "Share Grid"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeaderboardTab(mode);
                  setLeaderboardOpen(true);
                }}
                className="min-h-[46px] rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-slate-200 transition hover:border-teal-400/50 active:scale-95"
              >
                🏆 Ranks
              </button>
              <button
                type="button"
                onClick={() => setScreen("home")}
                className="min-h-[46px] rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-slate-200 transition hover:border-slate-500 active:scale-95"
              >
                Home
              </button>
            </div>
          </div>
        </main>
      )}

      {/* Leaderboard & Display Name Modal */}
      {leaderboardOpen && (
        <LeaderboardModal
          open={leaderboardOpen}
          onClose={() => setLeaderboardOpen(false)}
          localDateKey={localDateKey}
          initialTab={leaderboardTab}
          profile={profile}
          guestId={meta.guestId}
          guestName={meta.guestDisplayName}
          onDisplayNameUpdated={handleDisplayNameUpdated}
        />
      )}

      {/* Interactive Scratchpad Draw Pad */}
      {screen === "playing" && currentQuestion && (
        <DrawPad
          open={drawPadOpen}
          onClose={() => setDrawPadOpen(false)}
          questionKey={currentQuestion.id}
          questionLabel={`Q${currentQuestion.index}/20 · ${TOPIC_META[currentQuestion.topic].label}`}
          questionPrompt={currentQuestion.prompt}
          subprompt={currentQuestion.subprompt}
          onInkChange={setDrawPadHasInk}
        />
      )}
    </div>
  );
}
