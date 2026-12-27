"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import type { HealthScoreResult } from "../../lib/healthScore";

const OUTER_R = 34;
const INNER_R = 26;
const STROKE = 6;
const C_OUTER = 2 * Math.PI * OUTER_R;
const C_INNER = 2 * Math.PI * INNER_R;

function scoreLabel(score: number): string {
  if (score >= 70) return "Healthy";
  if (score >= 40) return "At Risk";
  return "Critical";
}

function scoreGradientId(score: number): string {
  if (score >= 70) return "health-green";
  if (score >= 40) return "health-amber";
  return "health-red";
}

const GRADIENT_STOPS: Record<string, [string, string]> = {
  "health-green": ["var(--success)", "var(--success)"],
  "health-amber": ["var(--warning)", "var(--warning)"],
  "health-red": ["var(--destructive)", "var(--destructive)"],
};

interface HealthScoreRingProps {
  health: HealthScoreResult;
  size?: number;
}

export function HealthScoreRing({ health, size = 80 }: HealthScoreRingProps) {
  const [hovered, setHovered] = useState(false);
  const reducedMotion = useReducedMotion();
  const outerOffset = C_OUTER * (1 - health.score / 100);
  const innerOffset = C_INNER * (1 - (health.score * 0.7) / 100);
  const gradId = scoreGradientId(health.score);
  const [startColor, endColor] = GRADIENT_STOPS[gradId]!;

  return (
    <div
      className="focus-visible:ring-ring/70 focus-visible:ring-offset-background relative flex flex-col items-center gap-1.5 rounded-lg focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      role="img"
      aria-label={`Project health: ${health.score}/100 — ${scoreLabel(health.score)}`}
      tabIndex={0}
    >
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox="0 0 80 80"
          fill="none"
          className="-rotate-90"
        >
          <defs>
            <linearGradient
              id={gradId}
              x1="0"
              y1="0"
              x2="80"
              y2="80"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor={startColor} stopOpacity="0.7" />
              <stop offset="1" stopColor={endColor} />
            </linearGradient>
          </defs>

          {/* Outer track */}
          <circle
            cx="40"
            cy="40"
            r={OUTER_R}
            stroke="color-mix(in srgb, var(--card) 6%, transparent)"
            strokeWidth={STROKE}
            fill="none"
          />

          {/* Outer arc */}
          <motion.circle
            cx="40"
            cy="40"
            r={OUTER_R}
            stroke={`url(#${gradId})`}
            strokeWidth={STROKE}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={C_OUTER}
            initial={reducedMotion ? false : { strokeDashoffset: C_OUTER }}
            animate={{ strokeDashoffset: outerOffset }}
            transition={{
              duration: reducedMotion ? 0 : 0.28,
              ease: [0.25, 1, 0.5, 1],
            }}
          />

          {/* Inner track */}
          <circle
            cx="40"
            cy="40"
            r={INNER_R}
            stroke="color-mix(in srgb, var(--card) 4%, transparent)"
            strokeWidth={3}
            fill="none"
          />

          {/* Inner arc (secondary ring, 70% fill) */}
          <motion.circle
            cx="40"
            cy="40"
            r={INNER_R}
            stroke={health.color}
            strokeWidth={2.5}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={C_INNER}
            initial={reducedMotion ? false : { strokeDashoffset: C_INNER }}
            animate={{ strokeDashoffset: innerOffset }}
            transition={{
              duration: reducedMotion ? 0 : 0.28,
              ease: [0.25, 1, 0.5, 1],
            }}
            opacity={0.4}
          />
        </svg>

        {/* Score number */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <motion.span
            className="leading-none tabular-nums"
            style={{
              color: health.color,
              fontFamily: "var(--font-metrics, sans-serif)",
              fontSize: 21,
              fontWeight: 700,
            }}
            initial={reducedMotion ? false : { opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: reducedMotion ? 0 : 0.2 }}
          >
            {health.score}
          </motion.span>
          <span className="text-muted-foreground font-mono text-xs leading-none">
            /100
          </span>
        </div>
      </div>

      {/* Label */}
      <span
        className="text-xs font-medium"
        style={{
          color: health.color,
        }}
      >
        {scoreLabel(health.score)}
      </span>

      {/* Tooltip breakdown */}
      <div
        className="pointer-events-none absolute -bottom-[130px] left-1/2 z-50 -translate-x-1/2 transition-[opacity,transform] duration-200 ease-out"
        style={{
          opacity: hovered ? 1 : 0,
          transform: `translateX(-50%) translateY(${hovered ? 0 : 4}px)`,
        }}
      >
        <div
          className="bg-popover border-border flex flex-col gap-2 rounded-xl border px-3.5 py-3 shadow-(--shadow-popover)"
          style={{
            minWidth: 168,
          }}
        >
          <span className="text-muted-foreground text-xs font-medium">
            Score breakdown
          </span>
          <BreakdownRow label="Schedule" value={health.scheduleContribution} />
          <BreakdownRow label="Budget" value={health.budgetContribution} />
          <BreakdownRow label="Velocity" value={health.velocityContribution} />
        </div>
      </div>
    </div>
  );
}

function BreakdownRow({ label, value }: { label: string; value: number }) {
  const color =
    value >= 70
      ? "var(--success)"
      : value >= 40
        ? "var(--warning)"
        : "var(--destructive)";

  return (
    <div className="flex items-center gap-2">
      <span className="text-muted-foreground w-14 text-xs">{label}</span>
      <div
        className="bg-muted flex-1 overflow-hidden rounded-full"
        style={{ height: 3 }}
      >
        <div
          className="h-full rounded-full"
          style={{
            width: `${value}%`,
            background: color,
          }}
        />
      </div>
      <span className="text-muted-foreground w-6 text-right text-xs tabular-nums">
        {value}
      </span>
    </div>
  );
}
