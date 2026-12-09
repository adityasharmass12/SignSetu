import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { X } from '@phosphor-icons/react'
import { useEffect, type ReactNode } from 'react'
import { DURATION_BASE } from '../../design/motion'
import { OVERLAY_SHADOW } from '../../design/tokens'
import { IconButton } from './IconButton'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  side?: boolean
  loading?: boolean
}

export function Modal({
  open,
  onClose,
  title,
  children,
  side = false,
  loading = false,
}: ModalProps) {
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
          className="fixed inset-0 z-[var(--z-modal)] flex justify-end bg-[#17140f]/55 p-3 sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : DURATION_BASE }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose()
          }}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label={title}
            aria-busy={loading || undefined}
            initial={
              reducedMotion
                ? { opacity: 0 }
                : side
                  ? { x: 24, opacity: 0 }
                  : { y: 8, opacity: 0 }
            }
            animate={{ x: 0, y: 0, opacity: 1 }}
            exit={
              reducedMotion
                ? { opacity: 0 }
                : side
                  ? { x: 20, opacity: 0 }
                  : { y: 6, opacity: 0 }
            }
            transition={{ duration: reducedMotion ? 0 : DURATION_BASE }}
            style={{ boxShadow: OVERLAY_SHADOW }}
            className={`my-auto max-h-full w-full overflow-auto rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--paper)] p-6 text-[var(--ink)] ${
              side ? 'max-w-md' : 'mx-auto max-w-2xl'
            }`}
          >
            <div className="mb-5 flex items-center justify-between border-b border-[var(--line)] pb-4">
              <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
                {title}
              </h2>
              <IconButton
                aria-label="Close dialog"
                variant="ghost"
                size="sm"
                onClick={onClose}
                icon={<X size={16} weight="regular" />}
              />
            </div>
            {loading ? (
              <p className="py-8 text-center text-sm text-[var(--muted)]">Loading...</p>
            ) : (
              children
            )}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
