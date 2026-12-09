import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type HTMLMotionProps,
} from 'framer-motion'
import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  type ReactElement,
  type ReactNode,
} from 'react'
import { X } from 'lucide-react'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg'

const buttonStyles: Record<ButtonVariant, string> = {
  primary:
    'border-transparent bg-gradient-to-r from-violet-500 to-indigo-500 text-white shadow-lg shadow-violet-950/30 hover:brightness-110',
  secondary:
    'border-white/10 bg-white/[0.06] text-neutral-100 hover:border-white/20 hover:bg-white/10',
  ghost: 'border-transparent bg-transparent text-neutral-300 hover:bg-white/[0.06] hover:text-white',
  danger: 'border-rose-400/20 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20',
}

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'min-h-8 px-3 text-xs',
  md: 'min-h-10 px-4 text-sm',
  lg: 'min-h-12 px-5 text-sm',
}

export interface ButtonProps
  extends Omit<HTMLMotionProps<'button'>, 'size' | 'children'> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  icon?: ReactNode
  children?: ReactNode
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  children,
  disabled,
  className = '',
  ...props
}: ButtonProps) {
  const reducedMotion = useReducedMotion()
  return (
    <motion.button
      type="button"
      whileHover={reducedMotion || disabled || loading ? undefined : { y: -1 }}
      whileTap={reducedMotion || disabled || loading ? undefined : { scale: 0.98 }}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-xl border font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 disabled:cursor-not-allowed disabled:opacity-45 ${buttonStyles[variant]} ${buttonSizes[size]} ${className}`}
      {...props}
    >
      {loading ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
      ) : (
        icon
      )}
      {children}
    </motion.button>
  )
}

export interface IconButtonProps extends ButtonProps {
  'aria-label': string
}

export function IconButton({
  className = '',
  size = 'md',
  ...props
}: IconButtonProps) {
  const iconSize = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10'
  return (
    <Button
      {...props}
      size={size}
      className={`${iconSize} !p-0 ${className}`}
    />
  )
}

export function GlassCard({
  children,
  className = '',
  ...props
}: HTMLMotionProps<'section'>) {
  const reducedMotion = useReducedMotion()
  return (
    <motion.section
      whileHover={reducedMotion ? undefined : { y: -2 }}
      transition={{ duration: 0.2 }}
      className={`glass-surface relative overflow-hidden rounded-[var(--radius-lg)] before:pointer-events-none before:absolute before:inset-x-5 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-white/20 before:to-transparent ${className}`}
      {...props}
    >
      {children}
    </motion.section>
  )
}

export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'error'
  className?: string
}) {
  const tones = {
    neutral: 'border-white/10 bg-white/[0.05] text-neutral-300',
    accent: 'border-violet-300/20 bg-violet-400/10 text-violet-200',
    success: 'border-emerald-300/20 bg-emerald-400/10 text-emerald-200',
    warning: 'border-amber-300/20 bg-amber-400/10 text-amber-100',
    error: 'border-rose-300/20 bg-rose-400/10 text-rose-200',
  }
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${tones[tone]} ${className}`}>
      {children}
    </span>
  )
}

export interface TabItem<T extends string> {
  id: T
  label: string
  icon?: ReactNode
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label = 'Options',
  className = '',
}: {
  items: TabItem<T>[]
  value: T
  onChange: (value: T) => void
  label?: string
  className?: string
}) {
  const id = useId()
  const reducedMotion = useReducedMotion()
  return (
    <div role="tablist" aria-label={label} className={`inline-flex max-w-full items-center gap-1 rounded-xl border border-white/[0.08] bg-black/20 p-1 ${className}`}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={value === item.id}
          onClick={() => onChange(item.id)}
          className={`relative inline-flex min-h-9 items-center justify-center gap-2 rounded-[0.65rem] px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 ${value === item.id ? 'text-white' : 'text-neutral-400 hover:text-neutral-100'}`}
        >
          {value === item.id && (
            <motion.span
              layoutId={`tab-indicator-${id}`}
              className="absolute inset-0 rounded-[0.65rem] border border-white/10 bg-gradient-to-r from-violet-500/25 to-cyan-400/10 shadow-[inset_0_1px_0_rgb(255_255_255/8%)]"
              transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 400, damping: 32 }}
            />
          )}
          {item.icon}
          <span className="relative z-10">{item.label}</span>
        </button>
      ))}
    </div>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}) {
  const reducedMotion = useReducedMotion()
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 rounded-full border transition-colors hover:brightness-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 disabled:cursor-not-allowed disabled:opacity-40 ${checked ? 'border-violet-300/50 bg-violet-500/70' : 'border-white/10 bg-white/10'}`}
    >
      <motion.span
        animate={{ x: checked ? 20 : 2 }}
        className="absolute top-[3px] h-4 w-4 rounded-full bg-white shadow-sm"
        transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 30 }}
      />
    </button>
  )
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  formatValue = (n) => n.toFixed(2),
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  formatValue?: (value: number) => string
}) {
  const id = useId()
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 text-xs">
        <label htmlFor={id} className="text-neutral-300">{label}</label>
        <output htmlFor={id} className="font-mono text-violet-200">{formatValue(value)}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="range-control w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80"
      />
    </div>
  )
}

export function ProgressBar({
  value,
  className = '',
  color = 'from-violet-500 to-cyan-300',
}: {
  value: number
  className?: string
  color?: string
}) {
  const reducedMotion = useReducedMotion()
  const progress = Math.max(0, Math.min(100, value))
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(progress)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`h-2 overflow-hidden rounded-full bg-white/[0.07] ${className}`}
    >
      <motion.div
        className={`h-full rounded-full bg-gradient-to-r ${color}`}
        animate={{ width: `${progress}%` }}
        transition={{ duration: reducedMotion ? 0 : 0.2 }}
      />
    </div>
  )
}

export function ProgressRing({
  value,
  size = 68,
  stroke = 5,
  children,
  label = 'Progress',
}: {
  value: number
  size?: number
  stroke?: number
  children?: ReactNode
  label?: string
}) {
  const gradientId = `ring-gradient-${useId().replace(/:/g, '')}`
  const reducedMotion = useReducedMotion()
  const progress = Math.max(0, Math.min(1, value))
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  return (
    <div className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="progressbar" aria-label={label} aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgb(255 255 255 / 9%)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          animate={{ strokeDashoffset: circumference * (1 - progress) }}
          transition={{ duration: reducedMotion ? 0 : 0.12 }}
        />
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#a78bfa" />
            <stop offset="100%" stopColor="#67e8f9" />
          </linearGradient>
        </defs>
      </svg>
      {children && <span className="absolute">{children}</span>}
    </div>
  )
}

export function Tooltip({
  content,
  children,
}: {
  content: string
  children: ReactNode
}) {
  return (
    <span className="group relative inline-flex">
      {isValidElement(children)
        ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, {
            'aria-describedby': `tooltip-${content.replace(/\W+/g, '-')}`,
          })
        : children}
      <span
        id={`tooltip-${content.replace(/\W+/g, '-')}`}
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-[var(--z-popover)] mb-2 w-max max-w-56 -translate-x-1/2 rounded-lg border border-white/10 bg-neutral-900 px-2.5 py-1.5 text-[11px] text-neutral-200 opacity-0 shadow-xl transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {content}
      </span>
    </span>
  )
}

export function Toast({
  message,
  onClose,
}: {
  message: string
  onClose: () => void
}) {
  const reducedMotion = useReducedMotion()
  useEffect(() => {
    const timer = window.setTimeout(onClose, 2800)
    return () => window.clearTimeout(timer)
  }, [message, onClose])
  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
      transition={{ duration: reducedMotion ? 0 : 0.18 }}
      className="glass-surface fixed bottom-6 left-1/2 z-[var(--z-toast)] flex -translate-x-1/2 items-center gap-3 rounded-xl px-4 py-3 text-sm text-neutral-100"
    >
      {message}
      <IconButton aria-label="Dismiss notification" size="sm" onClick={onClose} icon={<X size={14} />} />
    </motion.div>
  )
}

export function Modal({
  open,
  onClose,
  title,
  children,
  side = false,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  side?: boolean
}) {
  const reducedMotion = useReducedMotion()
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[var(--z-modal)] flex justify-end bg-black/65 p-3 backdrop-blur-sm sm:p-5"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.16 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose()
          }}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={
              reducedMotion
                ? { opacity: 0 }
                : side
                  ? { x: 32, opacity: 0 }
                  : { y: 12, opacity: 0 }
            }
            animate={{ x: 0, y: 0, opacity: 1 }}
            exit={
              reducedMotion
                ? { opacity: 0 }
                : side
                  ? { x: 24, opacity: 0 }
                  : { y: 8, opacity: 0 }
            }
            transition={{ duration: reducedMotion ? 0 : 0.2 }}
            className={`glass-surface my-auto max-h-full w-full overflow-auto rounded-2xl p-5 ${side ? 'max-w-md' : 'max-w-xl'}`}
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">{title}</h2>
              <IconButton aria-label="Close dialog" icon={<X size={18} />} onClick={onClose} />
            </div>
            {children}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-white/[0.07] ${className}`} />
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center gap-3 p-6 text-center">
      {icon && <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.04] text-violet-200">{icon}</div>}
      <div className="space-y-1">
        <h3 className="font-display text-base font-semibold text-neutral-100">{title}</h3>
        <p className="max-w-sm text-sm leading-relaxed text-neutral-400">{description}</p>
      </div>
      {action}
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] leading-none text-neutral-400">{children}</kbd>
}

export function ToastRegion({ children }: { children: ReactNode }) {
  return <AnimatePresence>{Children.map(children, (child) => child)}</AnimatePresence>
}
