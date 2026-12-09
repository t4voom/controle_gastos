import { animate, useReducedMotion } from 'framer-motion'
import { useEffect, useRef } from 'react'
import { formatBRL } from '@/lib/format'
import { duration, ease } from '@/styles/motion'

interface CountUpProps {
  /** Valor em centavos. */
  value: number
  className?: string
  format?: (cents: number) => string
  /** Mostra os centavos menores e mais apagados (visual de app de banco). */
  splitCents?: boolean
}

/**
 * Número que "conta" até o valor. Atualiza o DOM direto (sem re-render a
 * cada quadro) e respeita prefers-reduced-motion.
 */
export function CountUp({ value, className, format = (c) => formatBRL(c), splitCents = false }: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const current = useRef(0)
  const reduce = useReducedMotion()

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const render = (v: number) => {
      const text = format(Math.round(v))
      if (splitCents) {
        const i = text.lastIndexOf(',')
        el.innerHTML = ''
        const main = document.createElement('span')
        main.textContent = i >= 0 ? text.slice(0, i) : text
        el.appendChild(main)
        if (i >= 0) {
          const cents = document.createElement('span')
          cents.className = 'opacity-45'
          cents.textContent = text.slice(i)
          el.appendChild(cents)
        }
      } else {
        el.textContent = text
      }
    }
    if (reduce) {
      current.current = value
      render(value)
      return
    }
    const controls = animate(current.current, value, {
      duration: duration.countUp,
      ease: ease.outExpo,
      onUpdate: (v) => {
        current.current = v
        render(v)
      },
    })
    return () => controls.stop()
  }, [value, reduce, format, splitCents])

  return <span ref={ref} className={`tabular ${className ?? ''}`} aria-label={format(value)} />
}
