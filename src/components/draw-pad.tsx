"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { playToggleSound } from "@/lib/sound";

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  points: Point[];
  color: string;
  width: number;
  eraser: boolean;
}

interface DrawPadProps {
  open: boolean;
  onClose: () => void;
  questionKey: string;
  questionLabel: string;
  questionPrompt: string;
  subprompt?: string;
  onInkChange?: (hasInk: boolean) => void;
}

const PEN_COLORS = [
  { id: "white", label: "White ink", hex: "#F8FAFC" },
  { id: "teal", label: "Teal ink", hex: "#2DD4BF" },
  { id: "amber", label: "Amber ink", hex: "#FBBF24" },
] as const;

export function DrawPad({
  open,
  onClose,
  questionKey,
  questionLabel,
  questionPrompt,
  subprompt,
  onInkChange,
}: DrawPadProps) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [penColor, setPenColor] = useState<string>(PEN_COLORS[0].hex);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const prevQuestionKeyRef = useRef<string>(questionKey);

  // Reset scratchpad automatically whenever the question changes
  useEffect(() => {
    if (prevQuestionKeyRef.current !== questionKey) {
      prevQuestionKeyRef.current = questionKey;
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      void Promise.resolve().then(() => {
        setStrokes([]);
      });
    }
  }, [questionKey]);

  // Notify parent whether the current question has any drawn notes
  useEffect(() => {
    onInkChange?.(strokes.length > 0);
  }, [strokes.length, onInkChange]);

  // Allow Escape key to close the draw pad
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const drawSingleStroke = useCallback(
    (ctx: CanvasRenderingContext2D, stroke: Stroke) => {
      if (stroke.points.length === 0) return;

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = stroke.width;

      if (stroke.eraser) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.strokeStyle = "rgba(0,0,0,1)";
        ctx.fillStyle = "rgba(0,0,0,1)";
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = stroke.color;
        ctx.fillStyle = stroke.color;
      }

      if (stroke.points.length === 1) {
        const p = stroke.points[0];
        ctx.beginPath();
        ctx.arc(p.x, p.y, stroke.width / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length - 1; i += 1) {
        const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
        const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
        ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY);
      }
      const last = stroke.points[stroke.points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
      ctx.restore();
    },
    [],
  );

  const renderAllStrokes = useCallback(
    (list: Stroke[], liveStroke: Stroke | null = null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);

      for (const s of list) {
        drawSingleStroke(ctx, s);
      }
      if (liveStroke) {
        drawSingleStroke(ctx, liveStroke);
      }
    },
    [drawSingleStroke],
  );

  // Size canvas to container at native DPR and redraw when opened or resized
  useEffect(() => {
    if (!open) return;

    const resizeAndRender = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const nextW = Math.max(1, Math.floor(rect.width * dpr));
      const nextH = Math.max(1, Math.floor(rect.height * dpr));

      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      renderAllStrokes(strokes, activeStrokeRef.current);
    };

    resizeAndRender();
    const observer = new ResizeObserver(() => {
      resizeAndRender();
    });
    if (containerRef.current) {
      observer.observe(containerRef.current);
    }
    return () => observer.disconnect();
  }, [open, strokes, renderAllStrokes]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;

    const pt = getLocalPoint(e);
    const nextStroke: Stroke = {
      points: [pt],
      color: penColor,
      width: tool === "eraser" ? 20 : 2.8,
      eraser: tool === "eraser",
    };
    activeStrokeRef.current = nextStroke;
    renderAllStrokes(strokes, nextStroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
    e.preventDefault();
    const pt = getLocalPoint(e);
    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.2) return;
    pts.push(pt);
    renderAllStrokes(strokes, activeStrokeRef.current);
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    activePointerIdRef.current = null;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (finished) {
      setStrokes((prev) => [...prev, finished]);
    }
  };

  const handleUndo = () => {
    if (strokes.length === 0) return;
    playToggleSound(false);
    setStrokes((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    if (strokes.length === 0) return;
    playToggleSound(false);
    activeStrokeRef.current = null;
    setStrokes([]);
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scratchpad for math calculations"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="animate-panel-in flex h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-slate-700/90 bg-[#0D1426] shadow-2xl sm:h-[700px] sm:rounded-3xl">
        {/* Header + Current Question Reference */}
        <div className="border-b border-slate-800 bg-[#111A30] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-500/20 text-xs font-bold text-teal-300">
                ✎
              </span>
              <div>
                <h2 className="text-sm leading-tight font-extrabold text-white">
                  Scratchpad
                </h2>
                <p className="font-mono text-[10px] font-semibold text-slate-400">
                  {questionLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl bg-teal-500 px-3.5 text-xs font-extrabold text-slate-950 transition hover:bg-teal-400 active:scale-95"
            >
              Done
            </button>
          </div>

          <div className="mt-2.5 rounded-xl border border-slate-800/90 bg-slate-950/70 px-3 py-2">
            <p className="whitespace-pre-line font-mono text-xs leading-snug font-semibold text-slate-100">
              {questionPrompt}
            </p>
            {subprompt && (
              <p className="mt-0.5 text-[11px] text-slate-400">{subprompt}</p>
            )}
          </div>
        </div>

        {/* Drawing Canvas Area with Subtle Engineering Dot Grid */}
        <div
          ref={containerRef}
          className="relative flex-1 overflow-hidden bg-[#090F1E]"
          style={{
            backgroundImage:
              "radial-gradient(rgba(148, 163, 184, 0.2) 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        >
          {strokes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <p className="rounded-full border border-slate-800/80 bg-slate-900/60 px-3.5 py-1.5 text-xs font-medium text-slate-400">
                Write out your steps here — saved for this question
              </p>
            </div>
          )}
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            className={`h-full w-full touch-none select-none ${
              tool === "eraser" ? "cursor-cell" : "cursor-crosshair"
            }`}
          />
        </div>

        {/* Bottom Thumb-Zone Drawing Toolbar */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-[#111A30] px-3 py-2.5">
          {/* Pen colors & Eraser */}
          <div className="flex items-center gap-1.5">
            {PEN_COLORS.map((c) => {
              const active = tool === "pen" && penColor === c.hex;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-label={c.label}
                  onClick={() => {
                    setTool("pen");
                    setPenColor(c.hex);
                  }}
                  className={`flex h-11 w-11 items-center justify-center rounded-xl border transition active:scale-95 ${
                    active
                      ? "border-teal-400 bg-slate-800 ring-2 ring-teal-400/35"
                      : "border-slate-700/80 bg-slate-900/80 hover:border-slate-600"
                  }`}
                >
                  <span
                    className="h-4 w-4 rounded-full shadow-sm"
                    style={{ backgroundColor: c.hex }}
                  />
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setTool((t) => (t === "eraser" ? "pen" : "eraser"))}
              aria-pressed={tool === "eraser"}
              className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold transition active:scale-95 ${
                tool === "eraser"
                  ? "border-rose-400/70 bg-rose-500/20 text-rose-200"
                  : "border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-600 hover:text-white"
              }`}
            >
              Eraser
            </button>
          </div>

          {/* Undo & Clear */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={strokes.length === 0}
              className="min-h-[44px] rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 text-xs font-bold text-slate-200 transition hover:border-slate-500 active:scale-95 disabled:opacity-40"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={strokes.length === 0}
              className="min-h-[44px] rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 text-xs font-bold text-rose-300 transition hover:border-rose-400/50 hover:bg-rose-500/15 active:scale-95 disabled:opacity-40"
            >
              Clear
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
