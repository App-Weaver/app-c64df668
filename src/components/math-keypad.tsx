"use client";

import type { AnswerType } from "@/lib/math-evaluator";
import { playKeyTap } from "@/lib/sound";

interface MathKeypadProps {
  answerType: AnswerType;
  onInsert: (token: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onSubmit: () => void;
  disabled?: boolean;
  canSubmit: boolean;
  overclock: boolean;
  onToggleOverclock: () => void;
}

const KEY_BASE =
  "flex min-h-[46px] items-center justify-center rounded-xl font-mono text-base font-semibold select-none transition-transform duration-100 active:scale-95 disabled:opacity-45";

export function MathKeypad({
  answerType,
  onInsert,
  onBackspace,
  onClear,
  onSubmit,
  disabled = false,
  canSubmit,
  overclock,
  onToggleOverclock,
}: MathKeypadProps) {
  const press = (token: string) => {
    if (disabled) return;
    playKeyTap();
    onInsert(token);
  };

  // Context-aware symbol row so Calculus / Algebra / Pair questions have instant 1-tap symbols
  const symbolKeys =
    answerType === "pair"
      ? ["(", ",", ")", "-", "/"]
      : answerType === "expression"
        ? ["x", "^", "+", "-", "/"]
        : ["-", "/", ".", "π", "√("];

  return (
    <div className="w-full space-y-2 select-none">
      {/* Row 0: Context-aware math symbols */}
      <div className="grid grid-cols-5 gap-1.5">
        {symbolKeys.map((sym) => (
          <button
            key={sym}
            type="button"
            disabled={disabled}
            onClick={() => press(sym === "π" ? "pi" : sym)}
            className={`${KEY_BASE} border border-teal-400/25 bg-teal-500/12 text-teal-200 hover:bg-teal-500/20`}
          >
            {sym}
          </button>
        ))}
      </div>

      {/* Rows 1–4: Ergonomic numpad + action column */}
      <div className="grid grid-cols-4 gap-1.5">
        {["7", "8", "9"].map((d) => (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() => press(d)}
            className={`${KEY_BASE} border border-slate-700/80 bg-slate-800/90 text-slate-100 hover:bg-slate-700/90`}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            playKeyTap();
            onBackspace();
          }}
          aria-label="Backspace"
          className={`${KEY_BASE} border border-slate-700/80 bg-slate-800/60 text-slate-300 hover:bg-slate-700/80`}
        >
          ⌫
        </button>

        {["4", "5", "6"].map((d) => (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() => press(d)}
            className={`${KEY_BASE} border border-slate-700/80 bg-slate-800/90 text-slate-100 hover:bg-slate-700/90`}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            playKeyTap();
            onClear();
          }}
          className={`${KEY_BASE} border border-slate-700/80 bg-slate-800/60 font-sans text-xs font-bold tracking-wide text-slate-300 uppercase hover:bg-slate-700/80`}
        >
          Clear
        </button>

        {["1", "2", "3"].map((d) => (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() => press(d)}
            className={`${KEY_BASE} border border-slate-700/80 bg-slate-800/90 text-slate-100 hover:bg-slate-700/90`}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled}
          onClick={onToggleOverclock}
          aria-pressed={overclock}
          title="2× points if right, -150 pts & streak break if wrong"
          className={`${KEY_BASE} flex-col border font-sans text-[11px] leading-tight font-bold transition-colors ${
            overclock
              ? "border-amber-400 bg-amber-500/25 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.3)]"
              : "border-slate-700/80 bg-slate-800/60 text-slate-300 hover:border-amber-400/50 hover:text-amber-200"
          }`}
        >
          <span>2× RISK</span>
          <span className="text-[9px] font-medium opacity-80">
            {overclock ? "ARMED" : "OFF"}
          </span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => press("-")}
          className={`${KEY_BASE} border border-slate-700/80 bg-slate-800/90 text-slate-100 hover:bg-slate-700/90`}
        >
          −
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => press("0")}
          className={`${KEY_BASE} border border-slate-700/80 bg-slate-800/90 text-slate-100 hover:bg-slate-700/90`}
        >
          0
        </button>
        <button
          type="button"
          disabled={disabled || !canSubmit}
          onClick={onSubmit}
          className={`${KEY_BASE} col-span-2 bg-teal-500 font-sans text-sm font-extrabold tracking-wide text-slate-950 shadow-lg shadow-teal-500/25 hover:bg-teal-400 disabled:bg-slate-700 disabled:text-slate-400 disabled:shadow-none`}
        >
          SUBMIT ↵
        </button>
      </div>
    </div>
  );
}
