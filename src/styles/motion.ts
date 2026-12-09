import type { Transition } from 'framer-motion'

/**
 * Tokens de movimento. Use estes valores em vez de números soltos,
 * para que todas as animações do app tenham o mesmo "peso".
 */
export const spring = {
  /** Toques, botões, chips: rápido e firme. */
  snappy: { type: 'spring', stiffness: 520, damping: 34, mass: 0.7 },
  /** Cards, listas, elementos que entram na tela. */
  smooth: { type: 'spring', stiffness: 300, damping: 30 },
  /** Bottom sheets e painéis grandes. */
  sheet: { type: 'spring', stiffness: 380, damping: 38, mass: 0.9 },
  /** Itens que mudam de lugar (layout). */
  layout: { type: 'spring', stiffness: 420, damping: 36 },
} satisfies Record<string, Transition>

export const duration = {
  fast: 0.15,
  base: 0.25,
  slow: 0.45,
  countUp: 0.9,
} as const

export const ease = {
  outExpo: [0.16, 1, 0.3, 1],
  inOut: [0.65, 0, 0.35, 1],
} as const

/** Escala ao pressionar (microinteração padrão). */
export const tap = { scale: 0.97 } as const
export const tapSmall = { scale: 0.92 } as const

/** Entrada padrão de telas. */
export const pageTransition = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: duration.slow, ease: ease.outExpo } },
  exit: { opacity: 0, y: -6, transition: { duration: duration.fast } },
}

/** Lista em cascata. */
export const stagger = (step = 0.04) => ({
  animate: { transition: { staggerChildren: step } },
})

export const fadeUp = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: spring.smooth },
}
