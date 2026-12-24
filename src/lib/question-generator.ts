import { checkMathAnswer, type AnswerType } from "./math-evaluator";

export type MathTopic = "algebra" | "geometry" | "statistics" | "linear" | "calculus";

export type DiagramSpec =
  | { kind: "right-triangle"; a: string; b: string; c: string; unknown: "a" | "b" | "c" }
  | { kind: "circle"; radius: string; highlight: "area" | "circumference" }
  | { kind: "trapezoid"; b1: string; b2: string; h: string }
  | { kind: "triangle-angles"; a1: string; a2: string; a3: string }
  | { kind: "coordinate-segment"; x1: number; y1: number; x2: number; y2: number };

export interface MathQuestion {
  id: string;
  index: number; // 1..20
  topic: MathTopic;
  tierLabel: string;
  prompt: string;
  subprompt?: string;
  answerType: AnswerType;
  expectedAnswer: string;
  displayAnswer: string;
  placeholder: string;
  hint: string;
  solutionSteps: string[];
  diagram?: DiagramSpec;
  basePoints: number;
}

export const TOPIC_META: Record<
  MathTopic,
  { label: string; short: string; color: string; bg: string; border: string; hex: string }
> = {
  algebra: {
    label: "Algebra",
    short: "ALG",
    color: "text-sky-300",
    bg: "bg-sky-500/15",
    border: "border-sky-400/35",
    hex: "#38BDF8",
  },
  geometry: {
    label: "Geometry",
    short: "GEO",
    color: "text-emerald-300",
    bg: "bg-emerald-500/15",
    border: "border-emerald-400/35",
    hex: "#10B981",
  },
  statistics: {
    label: "Statistics",
    short: "STAT",
    color: "text-fuchsia-300",
    bg: "bg-fuchsia-500/15",
    border: "border-fuchsia-400/35",
    hex: "#E879F9",
  },
  linear: {
    label: "Linear Eq",
    short: "LIN",
    color: "text-amber-300",
    bg: "bg-amber-500/15",
    border: "border-amber-400/35",
    hex: "#F59E0B",
  },
  calculus: {
    label: "Calculus",
    short: "CALC",
    color: "text-violet-300",
    bg: "bg-violet-500/15",
    border: "border-violet-400/35",
    hex: "#A78BFA",
  },
};

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seedStr: string) {
  let a = hashSeed(seedStr) || 1;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min;
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)];
  const shuffle = <T,>(arr: readonly T[]): T[] => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return { next, int, pick, shuffle };
}

type Rng = ReturnType<typeof createRng>;

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function formatFraction(num: number, den: number): { canonical: string; display: string } {
  if (den < 0) {
    num = -num;
    den = -den;
  }
  const g = gcd(num, den);
  const n = num / g;
  const d = den / g;
  if (d === 1) {
    const s = String(n);
    return { canonical: s, display: s.replace("-", "−") };
  }
  return {
    canonical: `${n}/${d}`,
    display: `${n < 0 ? "−" : ""}${Math.abs(n)}/${d}`,
  };
}

function signedTerm(coeff: number, variable = "", isFirst = false): string {
  if (coeff === 0) return "";
  const abs = Math.abs(coeff);
  const sign = coeff < 0 ? (isFirst ? "−" : " − ") : isFirst ? "" : " + ";
  const mag = variable && abs === 1 ? "" : String(abs);
  return `${sign}${mag}${variable}`;
}

function canonicalTerm(coeff: number, variable = "", isFirst = false): string {
  if (coeff === 0) return "";
  const abs = Math.abs(coeff);
  const sign = coeff < 0 ? (isFirst ? "-" : " - ") : isFirst ? "" : " + ";
  const mag = variable && abs === 1 ? "" : String(abs);
  return `${sign}${mag}${variable}`;
}

/**
 * Picks format examples guaranteed never to match the question's actual answer,
 * so placeholders and subprompts never leak the solution.
 */
function pickNonAnswerExamples(
  candidates: readonly string[],
  expectedAnswer: string,
  answerType: AnswerType,
  count = 1,
): string[] {
  const safe: string[] = [];
  for (const candidate of candidates) {
    if (!checkMathAnswer(candidate, expectedAnswer, answerType).correct) {
      safe.push(candidate);
      if (safe.length === count) break;
    }
  }
  return safe;
}

// ---------- TIER 1: ALGEBRA (Q1–Q5) ----------

function makeAlgebraTemplates(rng: Rng): Array<Omit<MathQuestion, "id" | "index">> {
  // 1. Two-step linear equation: ax + b = c
  const qLinear = (): Omit<MathQuestion, "id" | "index"> => {
    const a = rng.pick([2, 3, 4, 5, 6, 7]);
    const x = rng.int(-6, 9);
    const b = rng.pick([-11, -9, -7, -5, -3, 4, 6, 8, 10, 12]);
    const c = a * x + b;
    const eq = `${a}x${signedTerm(b)} = ${c}`;
    const expectedAnswer = String(x);
    const [ex1, ex2] = pickNonAnswerExamples(
      ["12", "-8", "15", "-11"],
      expectedAnswer,
      "number",
      2,
    );
    return {
      topic: "algebra",
      tierLabel: "Stage 1 · Algebra",
      prompt: `Solve for x:  ${eq}`,
      answerType: "number",
      expectedAnswer,
      displayAnswer: expectedAnswer.replace("-", "−"),
      placeholder: `e.g. ${ex1} or ${ex2}`,
      hint: `Isolate ${a}x first by ${b >= 0 ? `subtracting ${b}` : `adding ${Math.abs(b)}`} from both sides.`,
      solutionSteps: [
        `${a}x = ${c} ${b >= 0 ? `− ${b}` : `+ ${Math.abs(b)}`} = ${c - b}`,
        `x = ${c - b} / ${a} = ${x}`,
      ],
      basePoints: 100,
    };
  };

  // 2. Variables on both sides: ax + b = dx + e
  const qBothSides = (): Omit<MathQuestion, "id" | "index"> => {
    const a = rng.int(4, 9);
    const d = rng.int(1, a - 2);
    const x = rng.int(-5, 8);
    const b = rng.int(-8, 10);
    const e = (a - d) * x + b;
    const lhs = `${a}x${signedTerm(b)}`;
    const rhs = `${d === 1 ? "x" : `${d}x`}${signedTerm(e)}`;
    return {
      topic: "algebra",
      tierLabel: "Stage 1 · Algebra",
      prompt: `Solve for x:  ${lhs} = ${rhs}`,
      answerType: "number",
      expectedAnswer: String(x),
      displayAnswer: String(x).replace("-", "−"),
      placeholder: "Enter x",
      hint: "Move x terms to one side and constants to the other.",
      solutionSteps: [
        `(${a} − ${d})x = ${e} ${b >= 0 ? `− ${b}` : `+ ${Math.abs(b)}`}`,
        `${a - d}x = ${e - b}  ⇒  x = ${x}`,
      ],
      basePoints: 110,
    };
  };

  // 3. Evaluate polynomial at x = k
  const qPolyEval = (): Omit<MathQuestion, "id" | "index"> => {
    const a = rng.pick([2, 3, -2, 4]);
    const b = rng.pick([-5, -3, -2, 2, 3, 5]);
    const c = rng.int(-7, 9);
    const k = rng.pick([-3, -2, 2, 3, 4]);
    const val = a * k * k + b * k + c;
    const expr = `${signedTerm(a, "x²", true)}${signedTerm(b, "x")}${signedTerm(c)}`;
    return {
      topic: "algebra",
      tierLabel: "Stage 1 · Algebra",
      prompt: `Evaluate f(${k}) if f(x) = ${expr}`,
      answerType: "number",
      expectedAnswer: String(val),
      displayAnswer: String(val).replace("-", "−"),
      placeholder: "Enter number",
      hint: `Substitute x = ${k} and compute powers before multiplying.`,
      solutionSteps: [
        `f(${k}) = ${a}(${k})² ${b >= 0 ? "+" : "−"} ${Math.abs(b)}(${k}) ${c >= 0 ? "+" : "−"} ${Math.abs(c)}`,
        `= ${a * k * k} ${b * k >= 0 ? "+" : "−"} ${Math.abs(b * k)} ${c >= 0 ? "+" : "−"} ${Math.abs(c)} = ${val}`,
      ],
      basePoints: 110,
    };
  };

  // 4. Quadratic positive root: x² - sx + p = 0 (asks for larger root)
  const qQuadratic = (): Omit<MathQuestion, "id" | "index"> => {
    const r1 = rng.int(2, 7);
    const r2 = rng.int(-5, r1 - 1);
    const sum = r1 + r2;
    const prod = r1 * r2;
    const poly = `x²${signedTerm(-sum, "x")}${signedTerm(prod)} = 0`;
    return {
      topic: "algebra",
      tierLabel: "Stage 1 · Algebra",
      prompt: `Find the larger root of  ${poly}`,
      answerType: "number",
      expectedAnswer: String(r1),
      displayAnswer: String(r1),
      placeholder: "Enter larger root",
      hint: `Factor into (x − r₁)(x − r₂) = 0 where r₁·r₂ = ${prod} and r₁ + r₂ = ${sum}.`,
      solutionSteps: [
        `Factor: (x ${r1 >= 0 ? `− ${r1}` : `+ ${Math.abs(r1)}`})(x ${r2 >= 0 ? `− ${r2}` : `+ ${Math.abs(r2)}`}) = 0`,
        `Roots are x = ${r1} and x = ${r2}; larger root is ${r1}.`,
      ],
      basePoints: 120,
    };
  };

  // 5. Simplify / expand algebraic expression
  const qSimplify = (): Omit<MathQuestion, "id" | "index"> => {
    const a = rng.int(2, 5);
    const b = rng.pick([-4, -3, -2, 2, 3, 4]);
    const c = rng.pick([2, 3, 4]);
    const d = rng.pick([-5, -3, 2, 3, 5]);
    const xCoeff = a + c;
    const constTerm = a * b + d;
    const displayAns = `${signedTerm(xCoeff, "x", true)}${signedTerm(constTerm)}`;
    const canonicalAns = `${canonicalTerm(xCoeff, "x", true)}${canonicalTerm(constTerm)}`;
    const [exampleExpr] = pickNonAnswerExamples(
      ["11x - 4", "8x + 7", "13x + 2"],
      canonicalAns,
      "expression",
    );
    return {
      topic: "algebra",
      tierLabel: "Stage 1 · Algebra",
      prompt: `Simplify:  ${a}(x ${b >= 0 ? `+ ${b}` : `− ${Math.abs(b)}`}) + ${c}x${signedTerm(d)}`,
      subprompt: "Write as an expression in x",
      answerType: "expression",
      expectedAnswer: canonicalAns,
      displayAnswer: displayAns,
      placeholder: `e.g. ${exampleExpr}`,
      hint: "Distribute the factor across the parentheses, then combine like terms.",
      solutionSteps: [
        `Distribute: ${a}x${signedTerm(a * b)} + ${c}x${signedTerm(d)}`,
        `Combine terms: ${displayAns}`,
      ],
      basePoints: 115,
    };
  };

  // 6. Exponent equation: 2^(x+k) = 2^m or 3^(x+k) = 3^m
  const qExponent = (): Omit<MathQuestion, "id" | "index"> => {
    const base = rng.pick([2, 3]);
    const targetExp = base === 2 ? rng.int(3, 6) : rng.int(2, 4);
    const rhs = Math.pow(base, targetExp);
    const shift = rng.pick([-2, -1, 1, 2, 3]);
    const x = targetExp - shift;
    const expStr = shift >= 0 ? `x + ${shift}` : `x − ${Math.abs(shift)}`;
    return {
      topic: "algebra",
      tierLabel: "Stage 1 · Algebra",
      prompt: `Solve for x:  ${base}^(${expStr}) = ${rhs}`,
      answerType: "number",
      expectedAnswer: String(x),
      displayAnswer: String(x).replace("-", "−"),
      placeholder: "Enter x",
      hint: `Rewrite ${rhs} as a power of ${base}.`,
      solutionSteps: [
        `${rhs} = ${base}^${targetExp}, so ${expStr} = ${targetExp}`,
        `x = ${targetExp} ${shift >= 0 ? `− ${shift}` : `+ ${Math.abs(shift)}`} = ${x}`,
      ],
      basePoints: 120,
    };
  };

  const pool = rng.shuffle([qLinear, qBothSides, qPolyEval, qQuadratic, qSimplify, qExponent]);
  return pool.slice(0, 4).map((fn) => fn());
}

// ---------- TIER 2: GEOMETRY (Q5–Q8) ----------

function makeGeometryTemplates(rng: Rng): Array<Omit<MathQuestion, "id" | "index">> {
  // 1. Pythagorean theorem (scaled Pythagorean triples)
  const qPythagoras = (): Omit<MathQuestion, "id" | "index"> => {
    const baseTriples: Array<[number, number, number]> = [
      [3, 4, 5],
      [5, 12, 13],
      [8, 15, 17],
      [6, 8, 10],
      [9, 12, 15],
    ];
    const [a0, b0, c0] = rng.pick(baseTriples);
    const scale = a0 <= 5 ? rng.pick([1, 2]) : 1;
    const a = a0 * scale;
    const b = b0 * scale;
    const c = c0 * scale;
    const askHyp = rng.next() > 0.4;

    if (askHyp) {
      return {
        topic: "geometry",
        tierLabel: "Stage 2 · Geometry",
        prompt: `Find the hypotenuse c of this right triangle.`,
        answerType: "number",
        expectedAnswer: String(c),
        displayAnswer: String(c),
        placeholder: "Enter c",
        hint: "Use the Pythagorean theorem: a² + b² = c².",
        solutionSteps: [
          `c² = ${a}² + ${b}² = ${a * a} + ${b * b} = ${c * c}`,
          `c = √${c * c} = ${c}`,
        ],
        diagram: { kind: "right-triangle", a: String(a), b: String(b), c: "?", unknown: "c" },
        basePoints: 140,
      };
    }

    return {
      topic: "geometry",
      tierLabel: "Stage 2 · Geometry",
      prompt: `Find the missing leg b of this right triangle.`,
      answerType: "number",
      expectedAnswer: String(b),
      displayAnswer: String(b),
      placeholder: "Enter b",
      hint: "Rearrange a² + b² = c² to solve for b = √(c² − a²).",
      solutionSteps: [
        `b² = ${c}² − ${a}² = ${c * c} − ${a * a} = ${b * b}`,
        `b = √${b * b} = ${b}`,
      ],
      diagram: { kind: "right-triangle", a: String(a), b: "?", c: String(c), unknown: "b" },
      basePoints: 145,
    };
  };

  // 2. Circle area or circumference (accepts exact pi like 16pi or decimal!)
  const qCircle = (): Omit<MathQuestion, "id" | "index"> => {
    const r = rng.int(3, 11);
    const askArea = rng.next() > 0.45;
    if (askArea) {
      const coeff = r * r;
      const expectedAnswer = `${coeff}pi`;
      const [examplePi] = pickNonAnswerExamples(
        ["7pi", "11pi", "13pi"],
        expectedAnswer,
        "number",
      );
      return {
        topic: "geometry",
        tierLabel: "Stage 2 · Geometry",
        prompt: `Find the area of a circle with radius r = ${r}.`,
        subprompt: `Answer in terms of π (e.g. ${examplePi}) or decimal`,
        answerType: "number",
        expectedAnswer,
        displayAnswer: `${coeff}π`,
        placeholder: `e.g. ${examplePi}`,
        hint: "Area of a circle: A = πr².",
        solutionSteps: [`A = π · ${r}² = ${coeff}π (≈ ${(coeff * Math.PI).toFixed(2)})`],
        diagram: { kind: "circle", radius: String(r), highlight: "area" },
        basePoints: 145,
      };
    }
    const coeff = 2 * r;
    const expectedAnswer = `${coeff}pi`;
    const [examplePi] = pickNonAnswerExamples(
      ["5pi", "9pi", "15pi"],
      expectedAnswer,
      "number",
    );
    return {
      topic: "geometry",
      tierLabel: "Stage 2 · Geometry",
      prompt: `Find the circumference of a circle with radius r = ${r}.`,
      subprompt: `Answer in terms of π (e.g. ${examplePi}) or decimal`,
      answerType: "number",
      expectedAnswer,
      displayAnswer: `${coeff}π`,
      placeholder: `e.g. ${examplePi}`,
      hint: "Circumference of a circle: C = 2πr.",
      solutionSteps: [`C = 2π · ${r} = ${coeff}π (≈ ${(coeff * Math.PI).toFixed(2)})`],
      diagram: { kind: "circle", radius: String(r), highlight: "circumference" },
      basePoints: 140,
    };
  };

  // 3. Trapezoid area
  const qTrapezoid = (): Omit<MathQuestion, "id" | "index"> => {
    const b1 = rng.int(4, 10);
    const b2 = b1 + rng.pick([2, 4, 6, 8]);
    const h = rng.pick([3, 4, 5, 6, 8]);
    const area = ((b1 + b2) * h) / 2;
    return {
      topic: "geometry",
      tierLabel: "Stage 2 · Geometry",
      prompt: `Find the area of this trapezoid (b₁ = ${b1}, b₂ = ${b2}, h = ${h}).`,
      answerType: "number",
      expectedAnswer: String(area),
      displayAnswer: String(area),
      placeholder: "Enter area",
      hint: "Trapezoid area: A = ½(b₁ + b₂) · h.",
      solutionSteps: [
        `Average base = (${b1} + ${b2}) / 2 = ${(b1 + b2) / 2}`,
        `Area = ${(b1 + b2) / 2} × ${h} = ${area}`,
      ],
      diagram: { kind: "trapezoid", b1: String(b1), b2: String(b2), h: String(h) },
      basePoints: 150,
    };
  };

  // 4. Triangle interior angle / algebraic angle
  const qAngles = (): Omit<MathQuestion, "id" | "index"> => {
    const a1 = rng.int(28, 74);
    const a2 = rng.int(32, 82);
    const x = 180 - a1 - a2;
    return {
      topic: "geometry",
      tierLabel: "Stage 2 · Geometry",
      prompt: `Find the missing interior angle x (in degrees).`,
      answerType: "number",
      expectedAnswer: String(x),
      displayAnswer: `${x}°`,
      placeholder: "Enter degrees",
      hint: "The interior angles of any triangle sum to 180°.",
      solutionSteps: [
        `x = 180 − (${a1} + ${a2})`,
        `x = 180 − ${a1 + a2} = ${x}°`,
      ],
      diagram: { kind: "triangle-angles", a1: `${a1}°`, a2: `${a2}°`, a3: "x" },
      basePoints: 135,
    };
  };

  // 5. Coordinate distance between two points (clean integer distance)
  const qDistance = (): Omit<MathQuestion, "id" | "index"> => {
    const triples: Array<[number, number, number]> = [
      [3, 4, 5],
      [6, 8, 10],
      [5, 12, 13],
    ];
    const [dx, dy, dist] = rng.pick(triples);
    const x1 = rng.int(-3, 2);
    const y1 = rng.int(-3, 2);
    const x2 = x1 + dx;
    const y2 = y1 + dy;
    return {
      topic: "geometry",
      tierLabel: "Stage 2 · Geometry",
      prompt: `Find the distance between (${x1}, ${y1}) and (${x2}, ${y2}).`,
      answerType: "number",
      expectedAnswer: String(dist),
      displayAnswer: String(dist),
      placeholder: "Enter distance",
      hint: "Distance formula: d = √((x₂ − x₁)² + (y₂ − y₁)²).",
      solutionSteps: [
        `Δx = ${dx}, Δy = ${dy}`,
        `d = √(${dx}² + ${dy}²) = √${dx * dx + dy * dy} = ${dist}`,
      ],
      diagram: { kind: "coordinate-segment", x1, y1, x2, y2 },
      basePoints: 155,
    };
  };

  // 6. Cylinder volume in terms of pi
  const qCylinder = (): Omit<MathQuestion, "id" | "index"> => {
    const r = rng.int(2, 6);
    const h = rng.int(3, 9);
    const vol = r * r * h;
    const expectedAnswer = `${vol}pi`;
    const [examplePi] = pickNonAnswerExamples(
      ["15pi", "21pi", "35pi"],
      expectedAnswer,
      "number",
    );
    return {
      topic: "geometry",
      tierLabel: "Stage 2 · Geometry",
      prompt: `Find the volume of a cylinder with radius r = ${r} and height h = ${h}.`,
      subprompt: `Answer in terms of π (e.g. ${examplePi}) or decimal`,
      answerType: "number",
      expectedAnswer,
      displayAnswer: `${vol}π`,
      placeholder: `e.g. ${examplePi}`,
      hint: "Cylinder volume: V = πr²h.",
      solutionSteps: [`V = π · ${r}² · ${h} = ${r * r} · ${h}π = ${vol}π`],
      basePoints: 155,
    };
  };

  const pool = rng.shuffle([qPythagoras, qCircle, qTrapezoid, qAngles, qDistance, qCylinder]);
  return pool.slice(0, 4).map((fn) => fn());
}

// ---------- TIER 3: STATISTICS (Q9–Q12) ----------

function makeStatisticsTemplates(rng: Rng): Array<Omit<MathQuestion, "id" | "index">> {
  // 1. Arithmetic mean of a dataset
  const qMean = (): Omit<MathQuestion, "id" | "index"> => {
    const n = rng.pick([5, 6]);
    const mean = rng.int(10, 26);
    const deltas: number[] = [];
    let running = 0;
    for (let i = 0; i < n - 1; i += 1) {
      const d = rng.int(-6, 6);
      deltas.push(d);
      running += d;
    }
    deltas.push(-running);
    const data = rng.shuffle(deltas.map((d) => mean + d));
    const sum = data.reduce((acc, v) => acc + v, 0);
    return {
      topic: "statistics",
      tierLabel: "Stage 3 · Statistics",
      prompt: `Find the mean (average) of:\n${data.join(", ")}`,
      answerType: "number",
      expectedAnswer: String(mean),
      displayAnswer: String(mean),
      placeholder: "Enter mean",
      hint: `Add all ${n} values together, then divide the total by ${n}.`,
      solutionSteps: [
        `Sum = ${data.join(" + ")} = ${sum}`,
        `Mean = ${sum} / ${n} = ${mean}`,
      ],
      basePoints: 155,
    };
  };

  // 2. Median of an unsorted dataset
  const qMedian = (): Omit<MathQuestion, "id" | "index"> => {
    const n = rng.pick([5, 6]);
    const start = rng.int(3, 18);
    const sorted: number[] = [start];
    for (let i = 1; i < n; i += 1) {
      sorted.push(sorted[i - 1] + rng.int(1, 7));
    }
    let shuffled = rng.shuffle(sorted);
    if (shuffled.every((v, idx) => v === sorted[idx])) {
      shuffled = [...sorted].reverse();
    }
    const isOdd = n % 2 === 1;
    const medNum = isOdd
      ? sorted[Math.floor(n / 2)]
      : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    const ansStr = Number.isInteger(medNum) ? String(medNum) : medNum.toFixed(1);
    return {
      topic: "statistics",
      tierLabel: "Stage 3 · Statistics",
      prompt: `Find the median of:\n${shuffled.join(", ")}`,
      answerType: "number",
      expectedAnswer: ansStr,
      displayAnswer: ansStr,
      placeholder: "Enter median",
      hint: isOdd
        ? "Sort the numbers from least to greatest and pick the middle value."
        : "Sort the numbers from least to greatest and average the two middle values.",
      solutionSteps: [
        `Sorted: ${sorted.join(", ")}`,
        isOdd
          ? `Middle value is ${ansStr}.`
          : `Average of middle two: (${sorted[n / 2 - 1]} + ${sorted[n / 2]}) / 2 = ${ansStr}`,
      ],
      basePoints: 160,
    };
  };

  // 3. Missing value to achieve a target mean
  const qMissingForMean = (): Omit<MathQuestion, "id" | "index"> => {
    const targetMean = rng.int(12, 24);
    const v1 = targetMean + rng.int(-6, 5);
    const v2 = targetMean + rng.int(-5, 6);
    const v3 = targetMean + rng.int(-6, 6);
    const x = 4 * targetMean - (v1 + v2 + v3);
    const knownSum = v1 + v2 + v3;
    return {
      topic: "statistics",
      tierLabel: "Stage 3 · Statistics",
      prompt: `Four numbers are ${v1}, ${v2}, ${v3}, and x. If their mean is ${targetMean}, find x.`,
      answerType: "number",
      expectedAnswer: String(x),
      displayAnswer: String(x).replace("-", "−"),
      placeholder: "Enter x",
      hint: "Multiply the target mean by 4 to get the required total sum, then subtract the 3 known values.",
      solutionSteps: [
        `Required sum = 4 × ${targetMean} = ${4 * targetMean}`,
        `x = ${4 * targetMean} − (${v1} + ${v2} + ${v3}) = ${4 * targetMean} − ${knownSum} = ${x}`,
      ],
      basePoints: 165,
    };
  };

  // 4. Simple probability (exact fraction or decimal)
  const qProbability = (): Omit<MathQuestion, "id" | "index"> => {
    const red = rng.int(2, 7);
    const blue = rng.int(2, 7);
    const green = rng.int(2, 6);
    const total = red + blue + green;
    const askNotGreen = rng.next() > 0.5;
    const fav = askNotGreen ? red + blue : red;
    const frac = formatFraction(fav, total);
    const [ex1, ex2] = pickNonAnswerExamples(
      ["3/11", "5/13", "2/9", "7/15"],
      frac.canonical,
      "number",
      2,
    );
    return {
      topic: "statistics",
      tierLabel: "Stage 3 · Statistics",
      prompt: askNotGreen
        ? `A bag holds ${red} red, ${blue} blue, and ${green} green marbles. What is P(not green)?`
        : `A bag holds ${red} red, ${blue} blue, and ${green} green marbles. What is P(red)?`,
      subprompt: "Answer as a fraction or decimal",
      answerType: "number",
      expectedAnswer: frac.canonical,
      displayAnswer: frac.display,
      placeholder: `e.g. ${ex1} or ${ex2}`,
      hint: "Probability = (favorable outcomes) / (total outcomes).",
      solutionSteps: [
        `Total marbles = ${red} + ${blue} + ${green} = ${total}`,
        `Favorable = ${fav}, so P = ${fav}/${total} = ${frac.display}`,
      ],
      basePoints: 165,
    };
  };

  // 5. Population variance of a 4-value symmetric dataset
  const qVariance = (): Omit<MathQuestion, "id" | "index"> => {
    const mean = rng.int(9, 21);
    const pairs: Array<[number, number]> = [
      [1, 3],
      [2, 4],
      [1, 5],
      [2, 6],
      [3, 5],
      [0, 4],
      [0, 2],
    ];
    const [a, b] = rng.pick(pairs);
    const data = rng.shuffle([mean - b, mean - a, mean + a, mean + b]);
    const sqSum = 2 * a * a + 2 * b * b;
    const variance = sqSum / 4;
    return {
      topic: "statistics",
      tierLabel: "Stage 3 · Statistics",
      prompt: `Find the population variance (σ²) of:\n${data.join(", ")}`,
      answerType: "number",
      expectedAnswer: String(variance),
      displayAnswer: String(variance),
      placeholder: "Enter σ²",
      hint: "Find the mean μ, square each (x − μ)², and divide the sum by 4.",
      solutionSteps: [
        `Mean μ = (${data.join(" + ")}) / 4 = ${mean}`,
        `Squared deviations sum = ${sqSum}, so σ² = ${sqSum} / 4 = ${variance}`,
      ],
      basePoints: 185,
    };
  };

  // 6. Expected value of a 2-outcome game
  const qExpectedValue = (): Omit<MathQuestion, "id" | "index"> => {
    const den = rng.pick([4, 5]);
    const pNum = rng.int(1, den - 1);
    const qNum = den - pNum;
    const v1 = rng.pick([6, 8, 10, 12, 15, 20]);
    const v2 = rng.pick([-4, 0, 2, 4, 5]);
    const expectedNum = pNum * v1 + qNum * v2;
    const frac = formatFraction(expectedNum, den);
    const pDec = (pNum / den).toString();
    const qDec = (qNum / den).toString();
    const decVal = expectedNum / den;
    const display = Number.isInteger(decVal)
      ? String(decVal).replace("-", "−")
      : String(decVal).replace("-", "−");
    return {
      topic: "statistics",
      tierLabel: "Stage 3 · Statistics",
      prompt: `A game pays ${v1} with probability ${pDec} and ${v2} with probability ${qDec}. Find the expected value E[X].`,
      answerType: "number",
      expectedAnswer: frac.canonical,
      displayAnswer: display,
      placeholder: "Enter E[X]",
      hint: "Expected value: E[X] = Σ x · P(x).",
      solutionSteps: [
        `E[X] = (${v1})(${pDec}) + (${v2})(${qDec})`,
        `= ${((v1 * pNum) / den).toString()} + ${((v2 * qNum) / den).toString()} = ${display}`,
      ],
      basePoints: 180,
    };
  };

  // 7. Z-score calculation
  const qZScore = (): Omit<MathQuestion, "id" | "index"> => {
    const mu = rng.pick([50, 60, 70, 75, 80, 100]);
    const sigma = rng.pick([4, 5, 8, 10]);
    const delta = rng.pick([-15, -12, -10, -8, -6, -4, 4, 6, 8, 10, 12, 15]);
    const x = mu + delta;
    const frac = formatFraction(delta, sigma);
    const decVal = delta / sigma;
    const display = String(decVal).replace("-", "−");
    const [ex1, ex2] = pickNonAnswerExamples(
      ["1.75", "-2.25", "0.35", "-3.5"],
      frac.canonical,
      "number",
      2,
    );
    return {
      topic: "statistics",
      tierLabel: "Stage 3 · Statistics",
      prompt: `A distribution has mean μ = ${mu} and standard deviation σ = ${sigma}. Find the z-score of x = ${x}.`,
      answerType: "number",
      expectedAnswer: frac.canonical,
      displayAnswer: display,
      placeholder: `e.g. ${ex1} or ${ex2}`,
      hint: "Z-score formula: z = (x − μ) / σ.",
      solutionSteps: [
        `z = (${x} − ${mu}) / ${sigma} = ${delta} / ${sigma}`,
        `z = ${display}`,
      ],
      basePoints: 175,
    };
  };

  const pool = rng.shuffle([
    qMean,
    qMedian,
    qMissingForMean,
    qProbability,
    qVariance,
    qExpectedValue,
    qZScore,
  ]);
  return pool.slice(0, 4).map((fn) => fn());
}

// ---------- TIER 4: LINEAR EQUATIONS & SYSTEMS (Q13–Q16) ----------

function makeLinearTemplates(rng: Rng): Array<Omit<MathQuestion, "id" | "index">> {
  // 1. Slope between two points
  const qSlope = (): Omit<MathQuestion, "id" | "index"> => {
    const x1 = rng.int(-4, 3);
    const y1 = rng.int(-4, 4);
    const dx = rng.pick([2, 3, 4, 5, 6]);
    const dy = rng.pick([-9, -6, -4, -3, 2, 3, 4, 6, 8, 9]);
    const x2 = x1 + dx;
    const y2 = y1 + dy;
    const frac = formatFraction(dy, dx);
    const [ex1, ex2] = pickNonAnswerExamples(
      ["5/7", "-7/4", "4/7", "-5/3"],
      frac.canonical,
      "number",
      2,
    );
    return {
      topic: "linear",
      tierLabel: "Stage 4 · Linear Eq",
      prompt: `Find the slope m of the line through (${x1}, ${y1}) and (${x2}, ${y2}).`,
      answerType: "number",
      expectedAnswer: frac.canonical,
      displayAnswer: frac.display,
      placeholder: `e.g. ${ex1} or ${ex2}`,
      hint: "Slope formula: m = (y₂ − y₁) / (x₂ − x₁).",
      solutionSteps: [
        `m = (${y2} − ${y1}) / (${x2} − ${x1}) = ${dy} / ${dx}`,
        `Simplified: m = ${frac.display}`,
      ],
      diagram: { kind: "coordinate-segment", x1, y1, x2, y2 },
      basePoints: 175,
    };
  };

  // 2. Find y-intercept of line with slope m passing through (x0, y0)
  const qIntercept = (): Omit<MathQuestion, "id" | "index"> => {
    const m = rng.pick([-4, -3, -2, 2, 3, 4, 5]);
    const x0 = rng.int(-4, 5);
    const b = rng.int(-9, 11);
    const y0 = m * x0 + b;
    return {
      topic: "linear",
      tierLabel: "Stage 4 · Linear Eq",
      prompt: `A line with slope m = ${m} passes through (${x0}, ${y0}). Find its y-intercept b.`,
      answerType: "number",
      expectedAnswer: String(b),
      displayAnswer: String(b).replace("-", "−"),
      placeholder: "Enter b",
      hint: "Plug (x, y) and m into y = mx + b and solve for b.",
      solutionSteps: [
        `${y0} = ${m}(${x0}) + b = ${m * x0} + b`,
        `b = ${y0} − (${m * x0}) = ${b}`,
      ],
      basePoints: 180,
    };
  };

  // 3. Perpendicular slope from standard form Ax + By = C
  const qPerpSlope = (): Omit<MathQuestion, "id" | "index"> => {
    const a = rng.pick([2, 3, 4, 5, 6]);
    const b = rng.pick([-5, -4, -3, -2, 2, 3, 4, 5]);
    const c = rng.int(4, 18);
    // Original slope is -a/b, perpendicular slope is b/a
    const perp = formatFraction(b, a);
    const orig = formatFraction(-a, b);
    const [ex1, ex2] = pickNonAnswerExamples(
      ["5/7", "-3/7", "7/4", "-4/7"],
      perp.canonical,
      "number",
      2,
    );
    return {
      topic: "linear",
      tierLabel: "Stage 4 · Linear Eq",
      prompt: `Find the slope of a line perpendicular to  ${a}x${signedTerm(b, "y")} = ${c}.`,
      answerType: "number",
      expectedAnswer: perp.canonical,
      displayAnswer: perp.display,
      placeholder: `e.g. ${ex1} or ${ex2}`,
      hint: "Rewrite in y = mx + b form, then take the negative reciprocal −1/m.",
      solutionSteps: [
        `Original slope m₁ = −A/B = ${orig.display}`,
        `Perpendicular slope m₂ = −1/m₁ = ${perp.display}`,
      ],
      basePoints: 190,
    };
  };

  // 4. Solve 2x2 Linear System (find x or y)
  const qSystem = (): Omit<MathQuestion, "id" | "index"> => {
    const x = rng.int(-4, 6);
    const y = rng.int(-4, 6);
    const a1 = rng.pick([1, 2, 3]);
    const b1 = rng.pick([1, 2, -1, -2]);
    const a2 = rng.pick([2, 3, 4]);
    let b2 = rng.pick([-3, -2, 1, 2, 3]);
    if (a1 * b2 - a2 * b1 === 0) b2 = b1 + 1;
    const c1 = a1 * x + b1 * y;
    const c2 = a2 * x + b2 * y;
    const askX = rng.next() > 0.5;
    const eq1 = `${signedTerm(a1, "x", true)}${signedTerm(b1, "y")} = ${c1}`;
    const eq2 = `${signedTerm(a2, "x", true)}${signedTerm(b2, "y")} = ${c2}`;
    const ans = askX ? x : y;
    return {
      topic: "linear",
      tierLabel: "Stage 4 · Linear Eq",
      prompt: `Solve the system for ${askX ? "x" : "y"}:\n${eq1}\n${eq2}`,
      answerType: "number",
      expectedAnswer: String(ans),
      displayAnswer: String(ans).replace("-", "−"),
      placeholder: `Enter ${askX ? "x" : "y"}`,
      hint: "Use elimination or substitution to cancel the other variable.",
      solutionSteps: [
        `Determinant Δ = (${a1})(${b2}) − (${a2})(${b1}) = ${a1 * b2 - a2 * b1}`,
        `Solution pair is (x, y) = (${x}, ${y}), so ${askX ? "x" : "y"} = ${ans}.`,
      ],
      basePoints: 200,
    };
  };

  // 5. 2x2 Matrix Determinant
  const qDeterminant = (): Omit<MathQuestion, "id" | "index"> => {
    const a = rng.int(-5, 7);
    const b = rng.int(-6, 6);
    const c = rng.int(-5, 6);
    const d = rng.int(-5, 7);
    const det = a * d - b * c;
    return {
      topic: "linear",
      tierLabel: "Stage 4 · Linear Eq",
      prompt: `Compute det([ ${a}, ${b} ; ${c}, ${d} ])`,
      subprompt: "2×2 matrix with top row [a, b] and bottom row [c, d]",
      answerType: "number",
      expectedAnswer: String(det),
      displayAnswer: String(det).replace("-", "−"),
      placeholder: "Enter determinant",
      hint: "For a 2×2 matrix [[a, b], [c, d]], det = ad − bc.",
      solutionSteps: [
        `det = (${a})(${d}) − (${b})(${c})`,
        `= ${a * d} − (${b * c}) = ${det}`,
      ],
      basePoints: 185,
    };
  };

  // 6. Intersection point of two lines as coordinate pair (x, y)
  const qIntersection = (): Omit<MathQuestion, "id" | "index"> => {
    const x = rng.int(-3, 5);
    const m1 = rng.pick([2, 3, 4]);
    const m2 = rng.pick([-2, -1, 1]);
    const y = rng.int(-4, 6);
    const b1 = y - m1 * x;
    const b2 = y - m2 * x;
    const l1 = `y = ${signedTerm(m1, "x", true)}${signedTerm(b1)}`;
    const l2 = `y = ${signedTerm(m2, "x", true)}${signedTerm(b2)}`;
    const expectedAnswer = `(${x}, ${y})`;
    const [examplePair] = pickNonAnswerExamples(
      ["(7, -8)", "(-6, 9)", "(8, 3)"],
      expectedAnswer,
      "pair",
    );
    return {
      topic: "linear",
      tierLabel: "Stage 4 · Linear Eq",
      prompt: `Find the intersection point (x, y) of:\n${l1}  and  ${l2}`,
      subprompt: "Format as (x, y)",
      answerType: "pair",
      expectedAnswer,
      displayAnswer: expectedAnswer,
      placeholder: `e.g. ${examplePair}`,
      hint: "Set the two right-hand expressions equal to find x, then substitute for y.",
      solutionSteps: [
        `(${m1} − (${m2}))x = ${b2} − (${b1}) ⇒ ${m1 - m2}x = ${b2 - b1} ⇒ x = ${x}`,
        `y = ${m1}(${x})${signedTerm(b1)} = ${y} ⇒ (${x}, ${y})`,
      ],
      basePoints: 205,
    };
  };

  const pool = rng.shuffle([qSlope, qIntercept, qPerpSlope, qSystem, qDeterminant, qIntersection]);
  return pool.slice(0, 4).map((fn) => fn());
}

// ---------- TIER 5: CALCULUS (Q17–Q20) ----------

function makeCalculusTemplates(rng: Rng): Array<Omit<MathQuestion, "id" | "index">> {
  // 1. Removable discontinuity limit: lim_{x->a} (x² - a²)/(x - a) or (x² + (b-a)x - ab)/(x - a)
  const qLimit = (): Omit<MathQuestion, "id" | "index"> => {
    const a = rng.pick([2, 3, 4, 5, -2, -3]);
    const b = rng.pick([1, 2, 3, 4, -1, -4]);
    const mid = b - a;
    const prod = -a * b;
    const val = a + b;
    const numStr = `x²${signedTerm(mid, "x")}${signedTerm(prod)}`;
    const denStr = a >= 0 ? `x − ${a}` : `x + ${Math.abs(a)}`;
    return {
      topic: "calculus",
      tierLabel: "Stage 5 · Calculus",
      prompt: `Evaluate  lim(x → ${a})  (${numStr}) / (${denStr})`,
      answerType: "number",
      expectedAnswer: String(val),
      displayAnswer: String(val).replace("-", "−"),
      placeholder: "Enter limit",
      hint: `Factor the numerator to cancel (${denStr}), then substitute x = ${a}.`,
      solutionSteps: [
        `Factor numerator: (${denStr})(x ${b >= 0 ? `+ ${b}` : `− ${Math.abs(b)}`})`,
        `Cancel (${denStr}) and evaluate at x = ${a}: ${a} ${b >= 0 ? `+ ${b}` : `− ${Math.abs(b)}`} = ${val}`,
      ],
      basePoints: 230,
    };
  };

  // 2. Symbolic power-rule derivative expression: d/dx (ax³ + bx² + cx + d)
  const qDerivativeExpr = (): Omit<MathQuestion, "id" | "index"> => {
    const a = rng.pick([1, 2, 3, 4]);
    const b = rng.pick([-5, -3, -2, 2, 3, 4]);
    const c = rng.pick([-6, -4, -1, 2, 5, 7]);
    const d = rng.int(-9, 9);
    const fStr = `${signedTerm(a, "x³", true)}${signedTerm(b, "x²")}${signedTerm(c, "x")}${signedTerm(d)}`;
    const da = 3 * a;
    const db = 2 * b;
    const dc = c;
    const displayAns = `${signedTerm(da, "x²", true)}${signedTerm(db, "x")}${signedTerm(dc)}`;
    const canonicalAns = `${canonicalTerm(da, "x^2", true)}${canonicalTerm(db, "x")}${canonicalTerm(dc)}`;
    const [subEx, phEx] = pickNonAnswerExamples(
      ["5x^2 - 7x + 3", "8x^2 + 3x - 9", "4x^2 - 9x + 1"],
      canonicalAns,
      "expression",
      2,
    );
    return {
      topic: "calculus",
      tierLabel: "Stage 5 · Calculus",
      prompt: `Find f'(x) for  f(x) = ${fStr}`,
      subprompt: `Write expression using ^ for powers (e.g. ${subEx})`,
      answerType: "expression",
      expectedAnswer: canonicalAns,
      displayAnswer: displayAns,
      placeholder: `e.g. ${phEx}`,
      hint: "Power rule: d/dx(k·xⁿ) = k·n·xⁿ⁻¹. Constants differentiate to 0.",
      solutionSteps: [
        `d/dx(${a}x³) = ${da}x²,  d/dx(${b}x²) = ${db}x,  d/dx(${c}x) = ${dc}`,
        `f'(x) = ${displayAns}`,
      ],
      basePoints: 250,
    };
  };

  // 3. Derivative evaluated at a point: f'(k) (tangent slope)
  const qTangentSlope = (): Omit<MathQuestion, "id" | "index"> => {
    const a = rng.pick([1, 2, 3]);
    const b = rng.pick([-4, -2, 2, 3, 5]);
    const c = rng.int(-6, 6);
    const k = rng.pick([-2, -1, 1, 2, 3]);
    const slope = 3 * a * k * k + 2 * b * k + c;
    const fStr = `${signedTerm(a, "x³", true)}${signedTerm(b, "x²")}${signedTerm(c, "x")}`;
    return {
      topic: "calculus",
      tierLabel: "Stage 5 · Calculus",
      prompt: `Find the slope of the tangent to f(x) = ${fStr} at x = ${k}.`,
      answerType: "number",
      expectedAnswer: String(slope),
      displayAnswer: String(slope).replace("-", "−"),
      placeholder: "Enter f'(x)",
      hint: `Differentiate term by term to get f'(x), then plug in x = ${k}.`,
      solutionSteps: [
        `f'(x) = ${3 * a}x²${signedTerm(2 * b, "x")}${signedTerm(c)}`,
        `f'(${k}) = ${3 * a}(${k})² + (${2 * b})(${k}) + (${c}) = ${slope}`,
      ],
      basePoints: 245,
    };
  };

  // 4. Definite integral: ∫_a^b (3px² + 2qx + r) dx (guaranteed integer result!)
  const qDefiniteIntegral = (): Omit<MathQuestion, "id" | "index"> => {
    const p = rng.pick([1, 2]);
    const q = rng.pick([-2, -1, 1, 2, 3]);
    const r = rng.int(-3, 5);
    const low = rng.pick([0, 1]);
    const high = low + rng.pick([2, 3]);
    const F = (x: number) => p * x * x * x + q * x * x + r * x;
    const val = F(high) - F(low);
    const integrand = `${signedTerm(3 * p, "x²", true)}${signedTerm(2 * q, "x")}${signedTerm(r)}`;
    return {
      topic: "calculus",
      tierLabel: "Stage 5 · Calculus",
      prompt: `Evaluate  ∫[${low} to ${high}] (${integrand}) dx`,
      answerType: "number",
      expectedAnswer: String(val),
      displayAnswer: String(val).replace("-", "−"),
      placeholder: "Enter exact value",
      hint: "Find antiderivative F(x) using ∫xⁿ dx = xⁿ⁺¹/(n+1), then compute F(b) − F(a).",
      solutionSteps: [
        `Antiderivative: F(x) = ${signedTerm(p, "x³", true)}${signedTerm(q, "x²")}${signedTerm(r, "x")}`,
        `F(${high}) − F(${low}) = ${F(high)} − (${F(low)}) = ${val}`,
      ],
      basePoints: 265,
    };
  };

  // 5. Critical point of a quadratic / local extremum
  const qCriticalPoint = (): Omit<MathQuestion, "id" | "index"> => {
    const a = rng.pick([1, 2, 3, -2, -1]);
    const critX = rng.int(-5, 6);
    const b = -2 * a * critX;
    const c = rng.int(-8, 9);
    const fStr = `${signedTerm(a, "x²", true)}${signedTerm(b, "x")}${signedTerm(c)}`;
    const extremumWord = a > 0 ? "minimum" : "maximum";
    return {
      topic: "calculus",
      tierLabel: "Stage 5 · Calculus",
      prompt: `At what x does f(x) = ${fStr} reach its ${extremumWord}?`,
      answerType: "number",
      expectedAnswer: String(critX),
      displayAnswer: String(critX).replace("-", "−"),
      placeholder: "Enter critical x",
      hint: "Set the first derivative f'(x) = 0 and solve for x.",
      solutionSteps: [
        `f'(x) = ${2 * a}x${signedTerm(b)} = 0`,
        `x = ${-b} / ${2 * a} = ${critX}`,
      ],
      basePoints: 240,
    };
  };

  // 6. Chain-rule derivative evaluated at x = k: f(x) = (ax + b)^n
  const qChainRule = (): Omit<MathQuestion, "id" | "index"> => {
    const a = rng.pick([2, 3]);
    const n = rng.pick([2, 3]);
    const k = rng.pick([1, 2]);
    const inner = rng.pick([1, 2, 3, -1, -2]);
    const b = inner - a * k;
    const val = n * Math.pow(inner, n - 1) * a;
    const inside = `${a}x${signedTerm(b)}`;
    return {
      topic: "calculus",
      tierLabel: "Stage 5 · Calculus",
      prompt: `If f(x) = (${inside})^${n}, find f'(${k}).`,
      answerType: "number",
      expectedAnswer: String(val),
      displayAnswer: String(val).replace("-", "−"),
      placeholder: "Enter value",
      hint: "Chain rule: d/dx[(u)ⁿ] = n·(u)ⁿ⁻¹ · u'.",
      solutionSteps: [
        `f'(x) = ${n}(${inside})^${n - 1} · ${a}`,
        `At x = ${k}: inside = ${inner}, so f'(${k}) = ${n}·(${inner})^${n - 1}·${a} = ${val}`,
      ],
      basePoints: 270,
    };
  };

  const pool = rng.shuffle([
    qLimit,
    qDerivativeExpr,
    qTangentSlope,
    qDefiniteIntegral,
    qCriticalPoint,
    qChainRule,
  ]);
  return pool.slice(0, 4).map((fn) => fn());
}

/**
 * Generates an escalating 20-question gauntlet:
 * Q1–Q4: Algebra, Q5–Q8: Geometry, Q9–Q12: Statistics, Q13–Q16: Linear Equations, Q17–Q20: Calculus
 */
export function generateGauntlet(seed: string): MathQuestion[] {
  const rng = createRng(seed);
  const raw: Array<Omit<MathQuestion, "id" | "index">> = [
    ...makeAlgebraTemplates(rng),
    ...makeGeometryTemplates(rng),
    ...makeStatisticsTemplates(rng),
    ...makeLinearTemplates(rng),
    ...makeCalculusTemplates(rng),
  ];

  return raw.map((q, idx) => ({
    ...q,
    id: `${seed}-q${idx + 1}`,
    index: idx + 1,
  }));
}

/**
 * Generates a fresh 20-question Practice gauntlet whose prompts are guaranteed
 * to differ from any excluded prompts (e.g. today's Daily 20 and the previous
 * Practice round) while preserving the same 20-question escalating structure.
 */
export function generatePracticeGauntlet(
  seed: string,
  excludePrompts: Iterable<string> = [],
): MathQuestion[] {
  const rng = createRng(seed);
  const blocked = new Set<string>(excludePrompts);

  const pickFourFresh = (
    maker: (r: Rng) => Array<Omit<MathQuestion, "id" | "index">>,
  ): Array<Omit<MathQuestion, "id" | "index">> => {
    const selected: Array<Omit<MathQuestion, "id" | "index">> = [];
    for (let attempt = 0; attempt < 40 && selected.length < 4; attempt += 1) {
      const batch = maker(rng);
      for (const q of batch) {
        if (!blocked.has(q.prompt)) {
          blocked.add(q.prompt);
          selected.push(q);
          if (selected.length === 4) break;
        }
      }
    }
    if (selected.length < 4) {
      for (const q of maker(rng)) {
        if (selected.length >= 4) break;
        selected.push(q);
      }
    }
    return selected;
  };

  const raw: Array<Omit<MathQuestion, "id" | "index">> = [
    ...pickFourFresh(makeAlgebraTemplates),
    ...pickFourFresh(makeGeometryTemplates),
    ...pickFourFresh(makeStatisticsTemplates),
    ...pickFourFresh(makeLinearTemplates),
    ...pickFourFresh(makeCalculusTemplates),
  ];

  return raw.map((q, idx) => ({
    ...q,
    id: `${seed}-q${idx + 1}`,
    index: idx + 1,
  }));
}
