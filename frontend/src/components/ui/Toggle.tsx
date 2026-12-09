import { motion, useReducedMotion } from 'framer-motion'
import { springSnappy } from '../../design/motion'

export interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
  loading?: boolean
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled = false,
  loading = false,
}: ToggleProps) {
  const reducedMotion = useReducedMotion()
  const isDisabled = Boolean(disabled || loading)

  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      aria-busy={loading || undefined}
      disabled={isDisabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45 ${
        checked
          ? 'border-[var(--accent)] bg-[var(--accent)]'
          : 'border-[var(--line)] bg-[var(--paper-2)]'
      } ${isDisabled ? '' : 'hover:border-[var(--ink)] active:scale-95'}`}
    >
      <motion.span
        animate={{ x: checked ? 22 : 3 }}
        transition={reducedMotion ? { duration: 0 } : springSnappy}
        className={`grid h-4 w-4 place-items-center rounded-full ${
          checked ? 'bg-[var(--paper)]' : 'bg-[var(--ink)]'
        }`}
      >
        {loading && (
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 animate-spin rounded-full border border-[var(--accent)] border-r-transparent"
          />
        )}
      </motion.span>
    </button>
  )
}
