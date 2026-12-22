"use client";

export interface BurstEvent {
  id: number;
  color: string;
  label?: string;
}

const PARTICLES = [
  { tx: "-64px", ty: "-44px", size: 7, delay: 0 },
  { tx: "-32px", ty: "-68px", size: 6, delay: 20 },
  { tx: "0px", ty: "-76px", size: 8, delay: 10 },
  { tx: "36px", ty: "-66px", size: 6, delay: 25 },
  { tx: "66px", ty: "-40px", size: 7, delay: 15 },
  { tx: "-58px", ty: "16px", size: 5, delay: 30 },
  { tx: "58px", ty: "18px", size: 5, delay: 30 },
  { tx: "-22px", ty: "-34px", size: 5, delay: 35 },
  { tx: "24px", ty: "-32px", size: 5, delay: 35 },
];

export function ParticleBurst({ burst }: { burst: BurstEvent | null }) {
  if (!burst) return null;

  return (
    <div
      key={burst.id}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-1/2 z-30 flex items-center justify-center"
    >
      {PARTICLES.map((p, idx) => (
        <span
          key={idx}
          className="animate-particle absolute rounded-full"
          style={
            {
              width: p.size,
              height: p.size,
              backgroundColor: burst.color,
              animationDelay: `${p.delay}ms`,
              "--tx": p.tx,
              "--ty": p.ty,
            } as React.CSSProperties
          }
        />
      ))}
      {burst.label && (
        <span
          className="animate-score-pop rounded-full px-3 py-1 text-sm font-extrabold tracking-tight text-white shadow-lg"
          style={{ backgroundColor: burst.color }}
        >
          {burst.label}
        </span>
      )}
    </div>
  );
}
