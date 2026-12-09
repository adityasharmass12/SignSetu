import type { Transition, Variants } from 'framer-motion'

/** 2 shared springs */
export const springSnappy: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.8,
}

export const springGentle: Transition = {
  type: 'spring',
  stiffness: 260,
  damping: 28,
  mass: 0.9,
}

/** 3 shared durations (seconds) */
export const DURATION_FAST = 0.14
export const DURATION_BASE = 0.2
export const DURATION_SLOW = 0.32

const EASE_OUT = [0.22, 1, 0.36, 1] as const

export const pageTransition: Transition = {
  duration: DURATION_BASE,
  ease: EASE_OUT,
}

export const pageFadeUp: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: pageTransition },
  exit: { opacity: 0, y: -6, transition: { duration: DURATION_FAST, ease: EASE_OUT } },
}
