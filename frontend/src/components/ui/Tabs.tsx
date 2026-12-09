import { motion, useReducedMotion } from 'framer-motion'
import { useId, type ReactNode } from 'react'
import { springSnappy } from '../../design/motion'

export interface TabItem<T extends string> {
  id: T
  label: string
  icon?: ReactNode
  disabled?: boolean
}

export interface TabsProps<T extends string> {
  items: TabItem<T>[]
  value: T
  onChange: (value: T) => void
  label?: string
  disabled?: boolean
  loading?: boolean
  className?: string
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label = 'Options',
  disabled = false,
  loading = false,
  className = '',
}: TabsProps<T>) {
  const id = useId()
  const reducedMotion = useReducedMotion()

  return (
    <div
      role="tablist"
      aria-label={label}
      aria-busy={loading || undefined}
      className={`inline-flex max-w-full items-center gap-1 rounded-[var(--radius-button)] border border-[var(--line)] bg-[var(--paper-2)] p-1 ${
        disabled ? 'opacity-50' : ''
      } ${className}`}
    >
      {items.map((item) => {
        const isActive = value === item.id
        const itemDisabled = Boolean(disabled || loading || item.disabled)

        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={itemDisabled}
            onClick={() => onChange(item.id)}
            className={`relative inline-flex min-h-9 items-center justify-center gap-2 rounded-[4px] px-3.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45 ${
              isActive
                ? 'text-[var(--paper)]'
                : itemDisabled
                  ? 'text-[var(--muted)]'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink)] active:bg-[var(--line)]'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={`tab-indicator-${id}`}
                className="absolute inset-0 rounded-[4px] bg-[var(--accent)]"
                transition={reducedMotion ? { duration: 0 } : springSnappy}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-2">
              {loading && isActive ? (
                <span
                  aria-hidden="true"
                  className="h-3 w-3 animate-spin rounded-full border-2 border-current border-r-transparent"
                />
              ) : (
                item.icon
              )}
              {item.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
