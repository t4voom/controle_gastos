import { motion } from 'framer-motion'
import type { BudgetLevel } from '@/domain/stats'
import { cn } from '@/lib/cn'
import { ease } from '@/styles/motion'

const LEVEL_COLOR: Record<BudgetLevel, string> = {
  ok: 'bg-accent',
  warn: 'bg-warning',
  over: 'bg-danger',
}

interface ProgressProps {
  /** 0..1 (valores acima de 1 enchem a barra). */
  value: number
  level?: BudgetLevel
  color?: string
  className?: string
}

export function Progress({ value, level = 'ok', color, className }: ProgressProps) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1)) * 100
  return (
    <div
      className={cn('h-2 w-full overflow-hidden rounded-full bg-surface-2', className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
    >
      <motion.div
        className={cn('h-full rounded-full', !color && LEVEL_COLOR[level])}
        style={color ? { background: color } : undefined}
        initial={{ width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.8, ease: ease.outExpo }}
      />
    </div>
  )
}
