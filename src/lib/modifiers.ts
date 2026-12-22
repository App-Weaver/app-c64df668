export type ModifierId =
  | "shield_forge"
  | "speed_surge"
  | "hint_lens"
  | "calculus_amp"
  | "streak_armor"
  | "precision_core";

export interface RunModifier {
  id: ModifierId;
  name: string;
  badge: string;
  description: string;
  accent: string;
}

export const ALL_MODIFIERS: RunModifier[] = [
  {
    id: "shield_forge",
    name: "Shield Forge",
    badge: "+1 Shield",
    description: "Restore +1 Shield immediately (up to 4 max).",
    accent: "emerald",
  },
  {
    id: "speed_surge",
    name: "Speed Surge",
    badge: "1.5× Speed",
    description: "Earn 50% extra speed bonus on every solve for the rest of the run.",
    accent: "sky",
  },
  {
    id: "hint_lens",
    name: "Formula Lens",
    badge: "+2 Hints",
    description: "Gain 2 Free Hints that reveal the formula without any score penalty.",
    accent: "teal",
  },
  {
    id: "calculus_amp",
    name: "Higher-Order Amp",
    badge: "1.4× T3–T4",
    description: "Boost Linear Equations & Calculus base points by +40%.",
    accent: "violet",
  },
  {
    id: "streak_armor",
    name: "Streak Armor",
    badge: "1× Guard",
    description: "Your next missed question won't reset your combo streak.",
    accent: "amber",
  },
  {
    id: "precision_core",
    name: "Precision Core",
    badge: "+90 pts",
    description: "Add +90 flat points to every clean solve without using a hint.",
    accent: "rose",
  },
];

export function pickDraftOptions(
  seed: number,
  ownedIds: ModifierId[],
  shields: number,
): RunModifier[] {
  // Deterministic shuffle based on seed
  const pool = ALL_MODIFIERS.filter((m) => {
    if (m.id === "shield_forge") return shields < 4;
    if (m.id === "hint_lens" || m.id === "streak_armor") return true;
    return !ownedIds.includes(m.id);
  });

  const copy = [...pool];
  let s = seed >>> 0;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, 3);
}
