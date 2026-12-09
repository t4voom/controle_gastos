import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'
import { RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

const TRIGGER = 72
const MAX = 120

/**
 * "Puxar para atualizar" no topo da página (toque). Chama `onRefresh` e
 * segura o indicador até a promessa terminar.
 */
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<unknown>; children: React.ReactNode }) {
  const y = useMotionValue(0)
  const [busy, setBusy] = useState(false)
  const reduce = useReducedMotion()
  const rotate = useTransform(y, [0, TRIGGER], [0, 270])
  const opacity = useTransform(y, [10, TRIGGER * 0.8], [0, 1])
  const scale = useTransform(y, [0, TRIGGER], [0.5, 1])
  const indicatorY = useTransform(y, (v) => v - 44)
  const state = useRef({ startY: 0, startX: 0, active: false, decided: false })
  const busyRef = useRef(false)

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      if (busyRef.current || window.scrollY > 0 || document.body.style.overflow === 'hidden') return
      const t = e.touches[0]
      state.current = { startY: t.clientY, startX: t.clientX, active: true, decided: false }
    }
    const onMove = (e: TouchEvent) => {
      const s = state.current
      if (!s.active) return
      const t = e.touches[0]
      const dy = t.clientY - s.startY
      const dx = t.clientX - s.startX
      if (!s.decided) {
        if (Math.abs(dx) > 8 || dy < -4) {
          s.active = false
          return
        }
        if (dy > 8) s.decided = true
        else return
      }
      if (window.scrollY > 0) {
        s.active = false
        y.set(0)
        return
      }
      y.set(Math.min(MAX, Math.max(0, dy * 0.45)))
    }
    const onEnd = async () => {
      const s = state.current
      if (!s.active) return
      s.active = false
      if (y.get() >= TRIGGER) {
        busyRef.current = true
        setBusy(true)
        animate(y, 56, { type: 'spring', stiffness: 400, damping: 30 })
        try {
          await onRefresh()
        } finally {
          busyRef.current = false
          setBusy(false)
          animate(y, 0, { type: 'spring', stiffness: 400, damping: 34 })
        }
      } else {
        animate(y, 0, { type: 'spring', stiffness: 500, damping: 36 })
      }
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd)
    window.addEventListener('touchcancel', onEnd)
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
    }
  }, [onRefresh, y])

  return (
    <div className="relative">
      <motion.div
        aria-hidden={!busy}
        className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center"
        style={{ y: indicatorY, opacity }}
      >
        <motion.div style={{ scale }} className="grid size-9 place-items-center rounded-full border border-line bg-elevated shadow-card">
          <motion.span style={{ rotate: busy ? undefined : rotate }} className={busy && !reduce ? 'animate-spin' : ''}>
            <RefreshCw className="size-4 text-accent" />
          </motion.span>
        </motion.div>
      </motion.div>
      <motion.div style={{ y }}>{children}</motion.div>
    </div>
  )
}
