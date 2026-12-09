import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { X } from '@phosphor-icons/react'
import { Children, useEffect, type ReactNode } from 'react'
import { DURATION_BASE } from '../../design/motion'
import { OVERLAY_SHADOW } from '../../design/tokens'
import { IconButton } from './IconButton'

export interface ToastProps {
  message: string
  onClose: () => void
  loading?: boolean
}

export function Toast({ message, onClose, loading = false }: ToastProps) {
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    if (loading) return
    const timer = window.setTimeout(onClose, 2800)
    return () => window.clearTimeout(timer)
  }, [message, onClose, loading])

  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-busy={loading || undefined}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
      transition={{ duration: reducedMotion ? 0 : DURATION_BASE }}
      style={{ boxShadow: OVERLAY_SHADOW }}
      className="fixed bottom-20 left-1/2 z-[var(--z-toast)] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-[var(--radius-button)] border border-[var(--ink-2)] bg-[var(--ink)] px-4 py-2.5 text-sm text-[var(--paper)] md:bottom-6"
    >
      {loading && (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--paper)] border-r-transparent"
        />
      )}
      <span>{message}</span>
      <IconButton
        aria-label="Dismiss notification"
        variant="ghost"
        size="sm"
        onClick={onClose}
        className="text-[var(--paper)] hover:bg-[var(--ink-2)] hover:text-[var(--paper)]"
        icon={<X size={15} weight="regular" />}
      />
    </motion.div>
  )
}

export function ToastRegion({ children }: { children: ReactNode }) {
  return <AnimatePresence>{Children.map(children, (child) => child)}</AnimatePresence>
}
