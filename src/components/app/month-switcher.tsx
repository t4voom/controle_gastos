import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import type { MonthKey } from '@/domain/types'
import { addMonthKey, capitalize, currentMonth, monthLabel } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { spring } from '@/styles/motion'
import { Button } from '../ui/button'

interface MonthSwitcherProps {
  month: MonthKey
  onChange: (month: MonthKey) => void
  className?: string
}

export function MonthSwitcher({ month, onChange, className }: MonthSwitcherProps) {
  const [direction, setDirection] = useState(0)
  const go = (delta: number) => {
    setDirection(delta)
    onChange(addMonthKey(month, delta))
  }
  const isCurrent = month === currentMonth()
  return (
    <div className={cn('flex items-center justify-between gap-2 rounded-full border border-line bg-elevated p-1', className)}>
      <Button variant="ghost" size="icon-sm" onClick={() => go(-1)} aria-label="Mês anterior">
        <ChevronLeft />
      </Button>
      <div className="relative flex h-9 flex-1 items-center justify-center overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          <motion.button
            key={month}
            type="button"
            custom={direction}
            initial={{ x: direction * 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: direction * -40, opacity: 0 }}
            transition={spring.snappy}
            onClick={() => !isCurrent && onChange(currentMonth())}
            className="text-body font-medium"
            title={isCurrent ? undefined : 'Voltar para o mês atual'}
          >
            {capitalize(monthLabel(month))}
          </motion.button>
        </AnimatePresence>
      </div>
      <Button variant="ghost" size="icon-sm" onClick={() => go(1)} aria-label="Próximo mês">
        <ChevronRight />
      </Button>
    </div>
  )
}
