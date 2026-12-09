import type { Transition, Variants } from 'framer-motion'

export const springSoft: Transition = {
  type: 'spring',
  stiffness: 280,
  damping: 26,
  mass: 0.8,
}

export const pageTransition: Transition = {
  duration: 0.24,
  ease: [0.2, 0.75, 0.25, 1],
}

export const fadeSlide: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: pageTransition },
  exit: { opacity: 0, y: -5, transition: { duration: 0.16 } },
}

export const staggerChildren: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
}

export const listItem: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: pageTransition },
}
