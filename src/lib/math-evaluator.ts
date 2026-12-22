/**
 * Safe recursive-descent math expression parser and equivalence checker.
 * Supports free-form numeric answers, fractions, decimals, pi/π, sqrt/√,
 * powers (^), implicit multiplication (2x, 3pi, 2(x+1)), algebraic expressions
 * via multi-point numerical equivalence, +C normalization, and coordinate pairs.
 */

export type AnswerType = "number" | "expression" | "pair";

type Token =
  | { type: "number"; value: number }
  | { type: "ident"; value: string }
  | { type: "op"; value: "+" | "-" | "*" | "/" | "^" }
  | { type: "lparen" }
  | { type: "rparen" };

type ExprNode =
  | { kind: "num"; value: number }
  | { kind: "var"; name: string }
  | { kind: "unary"; op: "+" | "-"; arg: ExprNode }
  | { kind: "binary"; op: "+" | "-" | "*" | "/" | "^"; left: ExprNode; right: ExprNode }
  | { kind: "call"; fn: string; arg: ExprNode };

const FUNCTIONS = new Set(["sqrt", "abs", "sin", "cos", "tan", "ln", "log"]);
const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

const SUPERSCRIPT_MAP: Record<string, string> = {
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
  "⁻": "-",
};

function normalizeUnicodeMath(raw: string): string {
  let s = raw
    .trim()
    .replace(/−|–|—/g, "-")
    .replace(/×|·|•/g, "*")
    .replace(/÷/g, "/")
    .replace(/π/gi, "pi")
    .replace(/√\s*\(/g, "sqrt(")
    .replace(/√\s*([0-9]+(?:\.[0-9]+)?|[a-zA-Z])/g, "sqrt($1)");

  // Replace unicode superscript sequences like x² -> x^(2)
  s = s.replace(/[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (seq) => {
    const converted = Array.from(seq)
      .map((ch) => SUPERSCRIPT_MAP[ch] ?? ch)
      .join("");
    return `^(${converted})`;
  });

  // Remove degree symbol if user typed e.g. 90°
  s = s.replace(/°/g, "");

  return s;
}

function stripLeadingAssignment(raw: string): string {
  // Strip prefixes like "x =", "y =", "f'(x) =", "dy/dx =", "m =", "b =", "d ="
  return raw.replace(/^(?:[a-zA-Z](?:'?\([a-zA-Z]\))?|dy\/dx)\s*=\s*/i, "").trim();
}

function stripConstantOfIntegration(raw: string): string {
  // Remove trailing "+ C" or "+ c" or "- c"
  return raw.replace(/\s*[+-]\s*c\s*$/i, "").trim();
}

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  const s = input.replace(/\s+/g, "");
  if (!s) return null;

  while (i < s.length) {
    const ch = s[i];

    if ((ch >= "0" && ch <= "9") || ch === ".") {
      const start = i;
      let dotCount = 0;
      while (i < s.length && ((s[i] >= "0" && s[i] <= "9") || s[i] === ".")) {
        if (s[i] === ".") dotCount += 1;
        i += 1;
      }
      if (dotCount > 1) return null;
      const numStr = s.slice(start, i);
      if (numStr === ".") return null;
      const val = Number(numStr);
      if (!Number.isFinite(val)) return null;
      tokens.push({ type: "number", value: val });
      continue;
    }

    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z")) {
      const start = i;
      while (
        i < s.length &&
        ((s[i] >= "a" && s[i] <= "z") || (s[i] >= "A" && s[i] <= "Z"))
      ) {
        i += 1;
      }
      const word = s.slice(start, i).toLowerCase();
      // Split combined tokens like "pix" or "xsin" if not a known function/constant
      if (FUNCTIONS.has(word) || word in CONSTANTS || word.length === 1) {
        tokens.push({ type: "ident", value: word });
      } else {
        // Greedily match known functions/constants or single-letter variables
        let pos = 0;
        while (pos < word.length) {
          let matched = false;
          for (const candidate of ["sqrt", "sin", "cos", "tan", "abs", "log", "ln", "pi"]) {
            if (word.startsWith(candidate, pos)) {
              tokens.push({ type: "ident", value: candidate });
              pos += candidate.length;
              matched = true;
              break;
            }
          }
          if (!matched) {
            tokens.push({ type: "ident", value: word[pos] });
            pos += 1;
          }
        }
      }
      continue;
    }

    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i += 1;
      continue;
    }

    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i += 1;
      continue;
    }

    // Unsupported character
    return null;
  }

  // Insert implicit multiplication tokens where appropriate:
  // number/rparen/ident(non-fn) followed by lparen/ident/number
  const expanded: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx += 1) {
    const curr = tokens[idx];
    const prev = expanded[expanded.length - 1];

    if (prev) {
      const prevIsValue =
        prev.type === "number" ||
        prev.type === "rparen" ||
        (prev.type === "ident" && !FUNCTIONS.has(prev.value));
      const currStartsValue =
        curr.type === "lparen" || curr.type === "ident" || curr.type === "number";

      if (prevIsValue && currStartsValue) {
        expanded.push({ type: "op", value: "*" });
      }
    }
    expanded.push(curr);
  }

  return expanded;
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  parse(): ExprNode | null {
    const node = this.parseAddSub();
    if (!node || this.pos !== this.tokens.length) return null;
    return node;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  private parseAddSub(): ExprNode | null {
    let left = this.parseMulDiv();
    if (!left) return null;

    while (true) {
      const t = this.peek();
      if (t && t.type === "op" && (t.value === "+" || t.value === "-")) {
        this.consume();
        const right = this.parseMulDiv();
        if (!right) return null;
        left = { kind: "binary", op: t.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseMulDiv(): ExprNode | null {
    let left = this.parseUnary();
    if (!left) return null;

    while (true) {
      const t = this.peek();
      if (t && t.type === "op" && (t.value === "*" || t.value === "/")) {
        this.consume();
        const right = this.parseUnary();
        if (!right) return null;
        left = { kind: "binary", op: t.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): ExprNode | null {
    const t = this.peek();
    if (t && t.type === "op" && (t.value === "+" || t.value === "-")) {
      this.consume();
      const arg = this.parseUnary();
      if (!arg) return null;
      return { kind: "unary", op: t.value, arg };
    }
    return this.parsePower();
  }

  private parsePower(): ExprNode | null {
    const base = this.parsePrimary();
    if (!base) return null;

    const t = this.peek();
    if (t && t.type === "op" && t.value === "^") {
      this.consume();
      const exp = this.parseUnary();
      if (!exp) return null;
      return { kind: "binary", op: "^", left: base, right: exp };
    }
    return base;
  }

  private parsePrimary(): ExprNode | null {
    const t = this.peek();
    if (!t) return null;

    if (t.type === "number") {
      this.consume();
      return { kind: "num", value: t.value };
    }

    if (t.type === "ident") {
      this.consume();
      if (FUNCTIONS.has(t.value)) {
        const next = this.peek();
        if (next && next.type === "lparen") {
          this.consume();
          const arg = this.parseAddSub();
          if (!arg) return null;
          const close = this.peek();
          if (!close || close.type !== "rparen") return null;
          this.consume();
          return { kind: "call", fn: t.value, arg };
        }
        // Allow e.g. sqrt2 or sinx
        const arg = this.parsePrimary();
        if (!arg) return null;
        return { kind: "call", fn: t.value, arg };
      }
      if (t.value in CONSTANTS) {
        return { kind: "num", value: CONSTANTS[t.value] };
      }
      return { kind: "var", name: t.value };
    }

    if (t.type === "lparen") {
      this.consume();
      const inner = this.parseAddSub();
      if (!inner) return null;
      const close = this.peek();
      if (!close || close.type !== "rparen") return null;
      this.consume();
      return inner;
    }

    return null;
  }
}

function evalNode(node: ExprNode, env: Record<string, number>): number {
  switch (node.kind) {
    case "num":
      return node.value;
    case "var":
      return env[node.name] ?? NaN;
    case "unary": {
      const v = evalNode(node.arg, env);
      return node.op === "-" ? -v : v;
    }
    case "binary": {
      const l = evalNode(node.left, env);
      const r = evalNode(node.right, env);
      switch (node.op) {
        case "+":
          return l + r;
        case "-":
          return l - r;
        case "*":
          return l * r;
        case "/":
          return r === 0 ? NaN : l / r;
        case "^":
          return Math.pow(l, r);
      }
    }
    case "call": {
      const a = evalNode(node.arg, env);
      switch (node.fn) {
        case "sqrt":
          return a < 0 ? NaN : Math.sqrt(a);
        case "abs":
          return Math.abs(a);
        case "sin":
          return Math.sin(a);
        case "cos":
          return Math.cos(a);
        case "tan":
          return Math.tan(a);
        case "ln":
          return a <= 0 ? NaN : Math.log(a);
        case "log":
          return a <= 0 ? NaN : Math.log10(a);
        default:
          return NaN;
      }
    }
  }
}

function collectVariables(node: ExprNode, out: Set<string>): void {
  if (node.kind === "var") {
    out.add(node.name);
  } else if (node.kind === "unary" || node.kind === "call") {
    collectVariables(node.arg, out);
  } else if (node.kind === "binary") {
    collectVariables(node.left, out);
    collectVariables(node.right, out);
  }
}

export function parseMathExpression(raw: string): ExprNode | null {
  const normalized = normalizeUnicodeMath(raw);
  if (!normalized) return null;
  const tokens = tokenize(normalized);
  if (!tokens) return null;
  return new Parser(tokens).parse();
}

function numbersClose(a: number, b: number, allowApprox = false): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  const diff = Math.abs(a - b);
  if (diff <= 1e-4) return true;
  if (allowApprox) {
    const scale = Math.max(1, Math.abs(b));
    return diff / scale <= 0.006; // Accepts 2-decimal rounded answers like 3.14 for pi or 28.27 for 9pi
  }
  return false;
}

function parsePair(raw: string): [string, string] | null {
  const cleaned = raw.trim().replace(/^\(\s*/, "").replace(/\s*\)$/, "");
  const parts = cleaned.split(",");
  if (parts.length !== 2) return null;
  const a = parts[0].trim();
  const b = parts[1].trim();
  if (!a || !b) return null;
  return [a, b];
}

export interface GradeResult {
  correct: boolean;
  parseError?: string;
}

export function checkMathAnswer(
  userInput: string,
  expectedAnswer: string,
  answerType: AnswerType,
): GradeResult {
  const trimmed = userInput.trim();
  if (!trimmed) {
    return { correct: false, parseError: "Enter an answer first." };
  }

  if (answerType === "pair") {
    const userPair = parsePair(trimmed);
    const expectedPair = parsePair(expectedAnswer);
    if (!userPair) {
      return { correct: false, parseError: "Format as a coordinate pair like (3, -2)." };
    }
    if (!expectedPair) return { correct: false };
    const u0 = parseMathExpression(userPair[0]);
    const u1 = parseMathExpression(userPair[1]);
    const e0 = parseMathExpression(expectedPair[0]);
    const e1 = parseMathExpression(expectedPair[1]);
    if (!u0 || !u1) {
      return { correct: false, parseError: "Could not read coordinate values." };
    }
    if (!e0 || !e1) return { correct: false };
    const match =
      numbersClose(evalNode(u0, {}), evalNode(e0, {}), true) &&
      numbersClose(evalNode(u1, {}), evalNode(e1, {}), true);
    return { correct: match };
  }

  const strippedUser = stripConstantOfIntegration(stripLeadingAssignment(trimmed));
  const strippedExpected = stripConstantOfIntegration(stripLeadingAssignment(expectedAnswer));

  const userAst = parseMathExpression(strippedUser);
  if (!userAst) {
    return {
      correct: false,
      parseError: "Check syntax — use numbers, /, ^, x, pi, or sqrt().",
    };
  }

  const expectedAst = parseMathExpression(strippedExpected);
  if (!expectedAst) {
    return { correct: false };
  }

  if (answerType === "number") {
    const userVars = new Set<string>();
    collectVariables(userAst, userVars);
    if (userVars.size > 0) {
      return { correct: false };
    }
    const userVal = evalNode(userAst, {});
    const expectedVal = evalNode(expectedAst, {});
    const involvesIrrational = /pi|π|sqrt|√/i.test(expectedAnswer);
    return { correct: numbersClose(userVal, expectedVal, involvesIrrational) };
  }

  // Algebraic expression comparison via multi-point sampling
  const expectedVars = new Set<string>();
  const userVars = new Set<string>();
  collectVariables(expectedAst, expectedVars);
  collectVariables(userAst, userVars);

  // Allow any subset of expected variables (e.g. constant answer when derivative is constant),
  // but reject extraneous unknown variables.
  for (const v of userVars) {
    if (!expectedVars.has(v)) {
      return { correct: false };
    }
  }

  const samplePoints = [-2.73, -1.19, 0.37, 1.41, 2.63, 3.89, 5.17];
  let validChecks = 0;

  for (const pt of samplePoints) {
    const env: Record<string, number> = {};
    let idx = 0;
    for (const v of expectedVars) {
      env[v] = pt + idx * 0.71;
      idx += 1;
    }
    const uVal = evalNode(userAst, env);
    const eVal = evalNode(expectedAst, env);
    if (!Number.isFinite(eVal)) continue;
    if (!Number.isFinite(uVal)) return { correct: false };
    if (!numbersClose(uVal, eVal, false)) {
      return { correct: false };
    }
    validChecks += 1;
  }

  return { correct: validChecks >= 3 };
}
