import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'
import { DURATION_FAST } from '../../design/motion'

export type ProgressRingTone = 'accent' | 'ok' | 'err' | 'ink'

const STROKE_MAP: Record<ProgressRingTone, string> = {
  accent: 'var(--accent)',
  ok: 'var(--ok)',
  err: 'var(--err)',
  ink: 'var(--ink)',
}

export interface ProgressRingProps {
  value: number
  size?: number
  stroke?: number
  tone?: ProgressRingTone
  disabled?: boolean
  loading?: boolean
  children?: ReactNode
  label?: string
}

export function ProgressRing({
  value,
  size = 64,
  stroke = 4,
  tone = 'accent',
  disabled = false,
  loading = false,
  children,
  label = 'Progress',
}: ProgressRingProps) {
  const reducedMotion = useReducedMotion()
  const progress = Math.max(0, Math.min(1, value))
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const strokeColor = disabled ? 'var(--muted)' : STROKE_MAP[tone]

  return (
    <div
      className={`relative inline-grid shrink-0 place-items-center ${disabled ? 'opacity-50' : ''}`}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-label={label}
      aria-busy={loading || undefined}
      aria-valuenow={loading ? undefined : Math.round(progress * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg
        width={size}
        height={size}
        className={`-rotate-90 ${loading && !reducedMotion ? 'animate-spin' : ''}`}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--line)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="butt"
          strokeDasharray={circumference}
          animate={{
            strokeDashoffset: loading
              ? circumference * 0.72
              : circumference * (1 - progress),
          }}
          transition={{ duration: reducedMotion ? 0 : DURATION_FAST }}
        />
      </svg>
      {children && (
        <span className="absolute font-mono text-[11px] tabular-nums text-[var(--ink)]">
          {children}
        </span>
      )}
    </div>
  )
}
