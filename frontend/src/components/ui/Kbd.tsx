import type { ReactNode } from 'react'

export interface KbdProps {
  children: ReactNode
  disabled?: boolean
  className?: string
}

export function Kbd({ children, disabled = false, className = '' }: KbdProps) {
  return (
    <kbd
      className={`inline-flex items-center rounded-[var(--radius-chip)] border border-[var(--line)] bg-[var(--paper-2)] px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums text-[var(--ink-2)] ${
        disabled ? 'opacity-45' : ''
      } ${className}`}
    >
      {children}
    </kbd>
  )
}
