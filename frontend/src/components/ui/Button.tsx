import { motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion'
import type { ReactNode } from 'react'
import { DURATION_FAST } from '../../design/motion'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'border-[var(--accent)] bg-[var(--accent)] text-[var(--paper)] hover:brightness-95 active:brightness-90',
  secondary:
    'border-[var(--line)] bg-[var(--paper-2)] text-[var(--ink)] hover:border-[var(--ink)] active:bg-[var(--line)]',
  ghost:
    'border-transparent bg-transparent text-[var(--ink-2)] hover:bg-[var(--paper-2)] hover:text-[var(--ink)] active:bg-[var(--line)]',
  danger:
    'border-[var(--err)] bg-[var(--err)] text-[var(--paper)] hover:brightness-95 active:brightness-90',
}

const ACTIVE_OVERRIDE: Record<ButtonVariant, string> = {
  primary: 'ring-2 ring-[var(--ink)] ring-offset-1 ring-offset-[var(--paper)]',
  secondary: 'border-[var(--ink)] bg-[var(--line)] text-[var(--ink)]',
  ghost: 'bg-[var(--paper-2)] text-[var(--ink)]',
  danger: 'ring-2 ring-[var(--ink)] ring-offset-1 ring-offset-[var(--paper)]',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-8 px-3 text-xs',
  md: 'min-h-10 px-4 text-sm',
  lg: 'min-h-12 px-5 text-base',
}

export interface ButtonProps
  extends Omit<HTMLMotionProps<'button'>, 'size' | 'children'> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  active?: boolean
  icon?: ReactNode
  children?: ReactNode
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  active = false,
  icon,
  children,
  disabled,
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  const reducedMotion = useReducedMotion()
  const isDisabled = Boolean(disabled || loading)

  return (
    <motion.button
      type={type}
      whileTap={reducedMotion || isDisabled ? undefined : { scale: 0.98 }}
      transition={{ duration: DURATION_FAST }}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      aria-pressed={active || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-[var(--radius-button)] border font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45 ${
        isDisabled
          ? variant === 'primary'
            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--paper)]'
            : variant === 'danger'
              ? 'border-[var(--err)] bg-[var(--err)] text-[var(--paper)]'
              : variant === 'ghost'
                ? 'border-transparent bg-transparent text-[var(--ink-2)]'
                : 'border-[var(--line)] bg-[var(--paper-2)] text-[var(--ink)]'
          : VARIANT_CLASSES[variant]
      } ${active ? ACTIVE_OVERRIDE[variant] : ''} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent"
        />
      ) : (
        icon
      )}
      {children}
    </motion.button>
  )
}
