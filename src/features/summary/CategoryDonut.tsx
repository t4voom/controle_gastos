import { motion, useReducedMotion } from 'framer-motion'
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Cell, Pie, PieChart } from 'recharts'
import { CategoryAvatar } from '@/components/app/category-avatar'
import { REST_ID, type CategorySlice } from '@/domain/stats'
import type { Category } from '@/domain/types'
import { cn } from '@/lib/cn'
import { formatBRL, formatPercent } from '@/lib/format'

interface CategoryDonutProps {
  slices: CategorySlice[]
  total: number
  resolve: (id: string) => Category
  previous: Map<string, number>
  /** Soma do mês anterior das categorias agrupadas em "Demais". */
  previousRest: number
  onOpen: (categoryId: string) => void
}

const SIZE = 184
/** Cinza neutro para "Demais" — não compete com as cores das categorias. */
const REST_CLASS = 'fill-fg/20'

/**
 * Rosca por categoria: até 5 fatias + "Demais". A identidade nunca depende
 * só da cor: a legenda ao lado traz emoji, nome, valor e %.
 */
export function CategoryDonut({ slices, total, resolve, previous, previousRest, onOpen }: CategoryDonutProps) {
  const [active, setActive] = useState<number | null>(null)
  const reduce = useReducedMotion()
  const focus = active !== null ? slices[active] : null
  const focusCategory = focus && focus.categoryId !== REST_ID ? resolve(focus.categoryId) : null

  return (
    <div className="flex flex-col items-center gap-5 md:flex-row md:items-start">
      <div className="chart relative shrink-0" style={{ width: SIZE, height: SIZE }} onPointerLeave={() => setActive(null)}>
        <PieChart width={SIZE} height={SIZE} accessibilityLayer={false}>
          <Pie
            data={slices}
            dataKey="cents"
            nameKey="categoryId"
            innerRadius={SIZE / 2 - 26}
            outerRadius={SIZE / 2 - 2}
            startAngle={90}
            endAngle={-270}
            cornerRadius={4}
            isAnimationActive={!reduce}
            animationDuration={800}
            animationEasing="ease-out"
            onMouseEnter={(_, i) => setActive(i)}
            onClick={(_, i) => setActive(active === i ? null : i)}
          >
            {slices.map((s, i) => (
              <Cell
                key={s.categoryId}
                fill={s.categoryId === REST_ID ? undefined : resolve(s.categoryId).color}
                className={cn(s.categoryId === REST_ID && REST_CLASS, 'cursor-pointer outline-none')}
                opacity={active === null || active === i ? 1 : 0.28}
              />
            ))}
          </Pie>
        </PieChart>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
          <motion.div key={focus?.categoryId ?? 'total'} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
            <p className="truncate text-caption text-fg-subtle">
              {focus ? (focusCategory ? `${focusCategory.emoji} ${focusCategory.name}` : 'Demais') : 'Total'}
            </p>
            <p className="tabular mt-0.5 text-[19px] font-semibold tracking-tight">{formatBRL(focus ? focus.cents : total, { hideZeroCents: true })}</p>
            {focus && <p className="tabular text-caption text-fg-muted">{formatPercent(focus.share)}</p>}
          </motion.div>
        </div>
      </div>

      <ul className="w-full min-w-0 flex-1 space-y-0.5" onPointerLeave={() => setActive(null)}>
        {slices.map((s, i) => {
          const rest = s.categoryId === REST_ID
          const category = rest ? null : resolve(s.categoryId)
          const prev = rest ? previousRest : (previous.get(s.categoryId) ?? 0)
          return (
            <li key={s.categoryId}>
              <button
                type="button"
                disabled={rest}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => category && onOpen(category.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors disabled:cursor-default',
                  active === i && 'bg-surface',
                )}
              >
                {category ? (
                  <CategoryAvatar category={category} size="sm" />
                ) : (
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-fg/10 text-small text-fg-muted" aria-hidden>
                    ⋯
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-small font-medium text-fg">{category ? category.name : `Demais (${s.count})`}</span>
                  <span className="flex items-center gap-1.5 text-caption text-fg-subtle">
                    <span className="tabular">{formatPercent(s.share)}</span>
                    <Delta current={s.cents} previous={prev} />
                  </span>
                </span>
                <span className="tabular shrink-0 text-small font-semibold">{formatBRL(s.cents)}</span>
                {category && <ChevronRight className="size-4 shrink-0 text-fg-subtle" />}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Seta + % contra o mês anterior. Gastar mais = rosa; menos = verde. */
export function Delta({ current, previous, className }: { current: number; previous: number; className?: string }) {
  if (previous <= 0) return current > 0 ? <span className={cn('text-fg-subtle', className)}>· novo</span> : null
  const ratio = (current - previous) / previous
  if (Math.abs(ratio) < 0.005) return <span className={cn('text-fg-subtle', className)}>· igual</span>
  const up = ratio > 0
  return (
    <span className={cn('tabular inline-flex items-center gap-0.5 font-medium', up ? 'text-expense' : 'text-income', className)}>
      {up ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />}
      <span className="sr-only">{up ? 'aumento de' : 'redução de'}</span>
      {formatPercent(Math.abs(ratio))}
    </span>
  )
}
