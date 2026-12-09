import type { ReactNode } from 'react'

export interface EmptyStateProps {
  icon?: ReactNode
  title: string
  description: string
  action?: ReactNode
  surface?: 'paper' | 'raised' | 'stage'
  loading?: boolean
  disabled?: boolean
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  surface = 'raised',
  loading = false,
  disabled = false,
}: EmptyStateProps) {
  const isStage = surface === 'stage'
  const titleColor = isStage ? 'text-[var(--paper)]' : 'text-[var(--ink)]'
  const descColor = isStage ? 'text-[var(--line)]' : 'text-[var(--ink-2)]'
  const iconBox = isStage
    ? 'border-[var(--ink-2)] bg-[var(--stage)] text-[var(--paper)]'
    : 'border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]'
  const containerSurface =
    surface === 'stage'
      ? 'border-[var(--ink-2)] bg-[var(--stage)]'
      : surface === 'paper'
        ? 'border-[var(--line)] bg-[var(--paper)]'
        : 'border-[var(--line)] bg-[var(--paper-2)]'

  return (
    <div
      aria-busy={loading || undefined}
      className={`flex min-h-44 flex-col items-center justify-center gap-3 rounded-[var(--radius-panel)] border p-6 text-center ${containerSurface} ${
        disabled ? 'opacity-50' : ''
      }`}
    >
      {icon && (
        <div
          className={`grid h-11 w-11 place-items-center rounded-[var(--radius-button)] border ${iconBox}`}
        >
          {icon}
        </div>
      )}
      <div className="space-y-1">
        <h3 className={`font-display text-base font-semibold ${titleColor}`}>
          {loading ? 'Loading...' : title}
        </h3>
        <p className={`max-w-sm text-sm leading-relaxed ${descColor}`}>{description}</p>
      </div>
      {action}
    </div>
  )
}
