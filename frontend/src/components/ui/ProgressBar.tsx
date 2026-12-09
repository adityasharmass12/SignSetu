import { motion, useReducedMotion } from 'framer-motion'
import { DURATION_BASE } from '../../design/motion'

export type ProgressBarTone = 'accent' | 'ink' | 'muted' | 'ok' | 'err'

const FILL_CLASSES: Record<ProgressBarTone, string> = {
  accent: 'bg-[var(--accent)]',
  ink: 'bg-[var(--ink)]',
  muted: 'bg-[var(--muted)]',
  ok: 'bg-[var(--ok)]',
  err: 'bg-[var(--err)]',
}

export interface ProgressBarProps {
  value: number
  tone?: ProgressBarTone
  disabled?: boolean
  loading?: boolean
  className?: string
  label?: string
}

export function ProgressBar({
  value,
  tone = 'accent',
  disabled = false,
  loading = false,
  className = '',
  label,
}: ProgressBarProps) {
  const reducedMotion = useReducedMotion()
  const progress = Math.max(0, Math.min(100, value))

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-busy={loading || undefined}
      aria-valuenow={loading ? undefined : Math.round(progress)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`h-0.5 overflow-hidden bg-[var(--line)] ${disabled ? 'opacity-45' : ''} ${className}`}
    >
      <motion.div
        className={`h-full ${disabled ? 'bg-[var(--muted)]' : FILL_CLASSES[tone]}`}
        animate={{ width: loading ? '35%' : `${progress}%` }}
        transition={{ duration: reducedMotion ? 0 : DURATION_BASE }}
      />
    </div>
  )
}
