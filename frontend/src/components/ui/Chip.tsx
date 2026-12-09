import type { ButtonHTMLAttributes, ReactNode } from 'react'

export type ChipTone = 'neutral' | 'accent' | 'ok' | 'err'

const TONE_CLASSES: Record<ChipTone, string> = {
  neutral: 'border-[var(--line)] bg-[var(--paper-2)] text-[var(--ink-2)]',
  accent: 'border-[var(--accent)] bg-[var(--paper)] text-[var(--accent)]',
  ok: 'border-[var(--ok)] bg-[var(--paper)] text-[var(--ok)]',
  err: 'border-[var(--err)] bg-[var(--paper)] text-[var(--err)]',
}

export interface ChipProps {
  children: ReactNode
  tone?: ChipTone
  selected?: boolean
  disabled?: boolean
  loading?: boolean
  onClick?: ButtonHTMLAttributes<HTMLButtonElement>['onClick']
  className?: string
  'aria-label'?: string
}

export function Chip({
  children,
  tone = 'neutral',
  selected = false,
  disabled = false,
  loading = false,
  onClick,
  className = '',
  'aria-label': ariaLabel,
}: ChipProps) {
  const baseClass = `inline-flex items-center gap-1.5 rounded-[var(--radius-chip)] border px-2.5 py-1 text-xs font-medium leading-none ${
    selected
      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--paper)]'
      : TONE_CLASSES[tone]
  }`

  if (!onClick) {
    return (
      <span
        aria-label={ariaLabel}
        aria-busy={loading || undefined}
        className={`${baseClass} ${disabled ? 'opacity-45' : ''} ${className}`}
      >
        {loading && (
          <span
            aria-hidden="true"
            className="h-3 w-3 animate-spin rounded-full border border-current border-r-transparent"
          />
        )}
        {children}
      </span>
    )
  }

  const isDisabled = Boolean(disabled || loading)
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isDisabled}
      aria-label={ariaLabel}
      aria-pressed={selected}
      aria-busy={loading || undefined}
      className={`${baseClass} transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45 ${
        isDisabled ? '' : selected ? 'hover:brightness-95 active:scale-[0.98]' : 'hover:border-[var(--ink)] active:bg-[var(--line)]'
      } ${className}`}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="h-3 w-3 animate-spin rounded-full border border-current border-r-transparent"
        />
      )}
      {children}
    </button>
  )
}
