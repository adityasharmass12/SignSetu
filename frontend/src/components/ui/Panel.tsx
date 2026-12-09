import type { ComponentPropsWithoutRef, ReactNode } from 'react'

export type PanelSurface = 'paper' | 'raised' | 'stage'
export type PanelRadius = 'panel' | 'square'

const SURFACE_CLASSES: Record<PanelSurface, string> = {
  paper: 'bg-[var(--paper)] text-[var(--ink)] border-[var(--line)]',
  raised: 'bg-[var(--paper-2)] text-[var(--ink)] border-[var(--line)]',
  stage: 'bg-[var(--stage)] text-[var(--paper)] border-[var(--ink-2)]',
}

const RADIUS_CLASSES: Record<PanelRadius, string> = {
  panel: 'rounded-[var(--radius-panel)]',
  square: 'rounded-none',
}

export interface PanelProps extends ComponentPropsWithoutRef<'section'> {
  surface?: PanelSurface
  radius?: PanelRadius
  loading?: boolean
  children: ReactNode
}

export function Panel({
  surface = 'paper',
  radius = 'panel',
  loading = false,
  className = '',
  children,
  ...props
}: PanelProps) {
  return (
    <section
      aria-busy={loading || undefined}
      className={`relative border ${SURFACE_CLASSES[surface]} ${RADIUS_CLASSES[radius]} ${
        loading ? 'opacity-70' : ''
      } ${className}`}
      {...props}
    >
      {children}
    </section>
  )
}

export interface ClickablePanelProps extends ComponentPropsWithoutRef<'button'> {
  surface?: PanelSurface
  radius?: PanelRadius
  active?: boolean
  loading?: boolean
  children: ReactNode
}

export function ClickablePanel({
  surface = 'paper',
  radius = 'panel',
  active = false,
  loading = false,
  disabled = false,
  className = '',
  children,
  type = 'button',
  ...props
}: ClickablePanelProps) {
  const isDisabled = Boolean(disabled || loading)
  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      aria-pressed={active || undefined}
      className={`relative block w-full border text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45 ${
        SURFACE_CLASSES[surface]
      } ${RADIUS_CLASSES[radius]} ${
        isDisabled
          ? ''
          : 'hover:border-[var(--ink)] active:bg-[var(--paper-2)]'
      } ${active ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
