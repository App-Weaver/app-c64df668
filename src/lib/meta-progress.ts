import type { MathTopic } from "./question-generator";

export interface MetaProgress {
  guestId: string;
  guestDisplayName: string;
  totalRuns: number;
  totalSolved: number;
  bestScore: number;
  bestStreak: number;
  perfectRuns: number;
  overclockSolves: number;
  dailyDatesPlayed: string[];
  topicSolves: Record<MathTopic, number>;
  dailyCompletedScores: Record<string, { score: number; correct: number; completed: boolean }>;
}

export interface Milestone {
  id: string;
  title: string;
  description: string;
  current: number;
  target: number;
  unlocked: boolean;
  progress: number;
}

const STORAGE_KEY = "sigma20_meta_v1";

function generateGuestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createDefaultMeta(): MetaProgress {
  return {
    guestId: generateGuestId(),
    guestDisplayName: "",
    totalRuns: 0,
    totalSolved: 0,
    bestScore: 0,
    bestStreak: 0,
    perfectRuns: 0,
    overclockSolves: 0,
    dailyDatesPlayed: [],
    topicSolves: {
      algebra: 0,
      geometry: 0,
      statistics: 0,
      linear: 0,
      calculus: 0,
    },
    dailyCompletedScores: {},
  };
}

export function loadMetaProgress(): MetaProgress {
  if (typeof window === "undefined") return createDefaultMeta();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = createDefaultMeta();
      saveMetaProgress(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<MetaProgress>;
    const defaults = createDefaultMeta();
    const merged: MetaProgress = {
      ...defaults,
      ...parsed,
      guestId: typeof parsed.guestId === "string" && parsed.guestId.trim() ? parsed.guestId : defaults.guestId,
      guestDisplayName: typeof parsed.guestDisplayName === "string" ? parsed.guestDisplayName : "",
      dailyDatesPlayed: Array.isArray(parsed.dailyDatesPlayed) ? parsed.dailyDatesPlayed : [],
      topicSolves: {
        ...defaults.topicSolves,
        ...(parsed.topicSolves ?? {}),
      },
      dailyCompletedScores:
        parsed.dailyCompletedScores && typeof parsed.dailyCompletedScores === "object"
          ? parsed.dailyCompletedScores
          : {},
    };
    return merged;
  } catch {
    return createDefaultMeta();
  }
}

export function saveMetaProgress(meta: MetaProgress): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export function computeMilestones(meta: MetaProgress): Milestone[] {
  const defs: Array<{ id: string; title: string; description: string; current: number; target: number }> = [
    {
      id: "first_run",
      title: "First Gauntlet",
      description: "Complete your first 20-question attempt",
      current: meta.totalRuns,
      target: 1,
    },
    {
      id: "algebra_adept",
      title: "Algebra Architect",
      description: "Solve 15 Algebra questions",
      current: meta.topicSolves.algebra,
      target: 15,
    },
    {
      id: "geometry_compass",
      title: "Euclid's Compass",
      description: "Solve 15 Geometry questions",
      current: meta.topicSolves.geometry,
      target: 15,
    },
    {
      id: "statistics_analyst",
      title: "Data Whisperer",
      description: "Solve 12 Statistics questions",
      current: meta.topicSolves.statistics,
      target: 12,
    },
    {
      id: "linear_weaver",
      title: "Matrix Weaver",
      description: "Solve 15 Linear Equations questions",
      current: meta.topicSolves.linear,
      target: 15,
    },
    {
      id: "calculus_fluxion",
      title: "Newton's Fluxion",
      description: "Solve 10 Calculus questions",
      current: meta.topicSolves.calculus,
      target: 10,
    },
    {
      id: "overclock_ace",
      title: "Overclock Daredevil",
      description: "Land 8 solves with 2× Overclock active",
      current: meta.overclockSolves,
      target: 8,
    },
    {
      id: "streak_10",
      title: "Flow State",
      description: "Reach a 10-question combo streak",
      current: meta.bestStreak,
      target: 10,
    },
    {
      id: "daily_3",
      title: "Daily Regular",
      description: "Play Daily 20 on 3 different days (cumulative)",
      current: meta.dailyDatesPlayed.length,
      target: 3,
    },
    {
      id: "century",
      title: "Centurion",
      description: "Solve 100 total math questions",
      current: meta.totalSolved,
      target: 100,
    },
    {
      id: "perfect_20",
      title: "Sigma Sovereign",
      description: "Clear a full 20/20 run with zero mistakes",
      current: meta.perfectRuns,
      target: 1,
    },
  ];

  return defs.map((d) => ({
    ...d,
    unlocked: d.current >= d.target,
    progress: Math.min(1, d.current / d.target),
  }));
}

/**
 * Returns the single closest upcoming milestone (unfinished momentum hook)
 * or a newly unlocked milestone if one was just completed in this run.
 */
export function getFeaturedMilestone(
  before: MetaProgress,
  after: MetaProgress,
): { milestone: Milestone; justUnlocked: boolean } {
  const prevList = computeMilestones(before);
  const nextList = computeMilestones(after);

  // Check if any milestone was newly unlocked this run
  for (let i = 0; i < nextList.length; i += 1) {
    if (nextList[i].unlocked && !prevList[i].unlocked) {
      return { milestone: nextList[i], justUnlocked: true };
    }
  }

  // Otherwise pick the locked milestone with highest progress percentage
  const locked = nextList
    .filter((m) => !m.unlocked)
    .sort((a, b) => b.progress - a.progress || a.target - b.target);

  if (locked.length > 0) {
    return { milestone: locked[0], justUnlocked: false };
  }

  return { milestone: nextList[nextList.length - 1], justUnlocked: false };
}
