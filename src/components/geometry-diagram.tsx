"use client";

import type { DiagramSpec } from "@/lib/question-generator";

export function GeometryDiagram({ diagram }: { diagram: DiagramSpec }) {
  switch (diagram.kind) {
    case "right-triangle":
      return (
        <svg
          viewBox="0 0 220 120"
          className="mx-auto h-24 w-auto max-w-full"
          role="img"
          aria-label="Right triangle diagram"
        >
          <polygon
            points="38,98 178,98 38,24"
            fill="rgba(16, 185, 129, 0.12)"
            stroke="#34D399"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <polyline
            points="38,84 52,84 52,98"
            fill="none"
            stroke="#34D399"
            strokeWidth="2"
          />
          <text
            x="24"
            y="65"
            fill={diagram.unknown === "a" ? "#FBBF24" : "#E2E8F0"}
            fontSize="14"
            fontWeight="700"
            textAnchor="end"
          >
            {diagram.a}
          </text>
          <text
            x="108"
            y="115"
            fill={diagram.unknown === "b" ? "#FBBF24" : "#E2E8F0"}
            fontSize="14"
            fontWeight="700"
            textAnchor="middle"
          >
            {diagram.b}
          </text>
          <text
            x="122"
            y="53"
            fill={diagram.unknown === "c" ? "#FBBF24" : "#E2E8F0"}
            fontSize="14"
            fontWeight="700"
            textAnchor="start"
          >
            {diagram.c}
          </text>
        </svg>
      );

    case "circle":
      return (
        <svg
          viewBox="0 0 180 116"
          className="mx-auto h-24 w-auto max-w-full"
          role="img"
          aria-label="Circle diagram"
        >
          <circle
            cx="90"
            cy="58"
            r="44"
            fill={diagram.highlight === "area" ? "rgba(16, 185, 129, 0.18)" : "rgba(16, 185, 129, 0.05)"}
            stroke="#34D399"
            strokeWidth={diagram.highlight === "circumference" ? "3.5" : "2.2"}
          />
          <line
            x1="90"
            y1="58"
            x2="134"
            y2="58"
            stroke="#FBBF24"
            strokeWidth="2.5"
            strokeDasharray="4 3"
          />
          <circle cx="90" cy="58" r="3.5" fill="#FBBF24" />
          <text
            x="112"
            y="50"
            fill="#FBBF24"
            fontSize="14"
            fontWeight="700"
            textAnchor="middle"
          >
            r = {diagram.radius}
          </text>
        </svg>
      );

    case "trapezoid":
      return (
        <svg
          viewBox="0 0 240 116"
          className="mx-auto h-24 w-auto max-w-full"
          role="img"
          aria-label="Trapezoid diagram"
        >
          <polygon
            points="72,26 168,26 206,94 34,94"
            fill="rgba(16, 185, 129, 0.13)"
            stroke="#34D399"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <line
            x1="72"
            y1="26"
            x2="72"
            y2="94"
            stroke="#FBBF24"
            strokeWidth="2"
            strokeDasharray="4 3"
          />
          <text x="120" y="18" fill="#E2E8F0" fontSize="13" fontWeight="700" textAnchor="middle">
            b₁ = {diagram.b1}
          </text>
          <text x="120" y="112" fill="#E2E8F0" fontSize="13" fontWeight="700" textAnchor="middle">
            b₂ = {diagram.b2}
          </text>
          <text x="80" y="64" fill="#FBBF24" fontSize="13" fontWeight="700" textAnchor="start">
            h = {diagram.h}
          </text>
        </svg>
      );

    case "triangle-angles":
      return (
        <svg
          viewBox="0 0 220 116"
          className="mx-auto h-24 w-auto max-w-full"
          role="img"
          aria-label="Triangle angles diagram"
        >
          <polygon
            points="32,96 188,96 106,20"
            fill="rgba(16, 185, 129, 0.12)"
            stroke="#34D399"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <text x="64" y="88" fill="#E2E8F0" fontSize="13" fontWeight="700" textAnchor="middle">
            {diagram.a1}
          </text>
          <text x="154" y="88" fill="#E2E8F0" fontSize="13" fontWeight="700" textAnchor="middle">
            {diagram.a2}
          </text>
          <text x="106" y="45" fill="#FBBF24" fontSize="14" fontWeight="700" textAnchor="middle">
            {diagram.a3}
          </text>
        </svg>
      );

    case "coordinate-segment": {
      const dx = diagram.x2 - diagram.x1;
      const dy = diagram.y2 - diagram.y1;
      const rising = dy >= 0;
      const yA = rising ? 86 : 30;
      const yB = rising ? 30 : 86;
      return (
        <svg
          viewBox="0 0 240 116"
          className="mx-auto h-24 w-auto max-w-full"
          role="img"
          aria-label="Coordinate segment diagram"
        >
          <line x1="20" y1="58" x2="220" y2="58" stroke="rgba(148,163,184,0.22)" strokeWidth="1" />
          <line x1="120" y1="12" x2="120" y2="104" stroke="rgba(148,163,184,0.22)" strokeWidth="1" />
          <line
            x1="56"
            y1={yA}
            x2="184"
            y2={yB}
            stroke="#F59E0B"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle cx="56" cy={yA} r="4.5" fill="#38BDF8" />
          <circle cx="184" cy={yB} r="4.5" fill="#38BDF8" />
          <text
            x="56"
            y={rising ? 104 : 20}
            fill="#E2E8F0"
            fontSize="12"
            fontWeight="700"
            textAnchor="middle"
          >
            ({diagram.x1}, {diagram.y1})
          </text>
          <text
            x="184"
            y={rising ? 20 : 104}
            fill="#E2E8F0"
            fontSize="12"
            fontWeight="700"
            textAnchor="middle"
          >
            ({diagram.x2}, {diagram.y2})
          </text>
          <text x="120" y="106" fill="rgba(148,163,184,0.75)" fontSize="10" textAnchor="middle">
            Δx = {dx}
          </text>
        </svg>
      );
    }
  }
}
