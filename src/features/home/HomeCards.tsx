import { motion } from 'framer-motion'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Landmark, TrendingDown, TrendingUp, X } from 'lucide-react'
import { useState } from 'react'
import { Card, CardTitle, Eyebrow } from '@/components/ui/card'
import { CountUp } from '@/components/ui/count-up'
import { Skeleton } from '@/components/ui/skeleton'
import type { Comparison, DayPoint, Totals } from '@/domain/stats'
import type { AccountBalance } from '@/features/balance/useAccountBalance'
import { cn } from '@/lib/cn'
import { capitalize, parseISODate, relativeDayLabel, WEEKDAYS_SHORT } from '@/lib/dates'
import { formatBRL, formatPercent } from '@/lib/format'
import { ease } from '@/styles/motion'

/* ── Saldo em conta / saldo do mês ─────────────────────── */

interface BalanceCardProps {
  monthName: string
  totals: Totals | undefined
  /** Saldo em conta (undefined: carregando). */
  account: AccountBalance | undefined
  /** Abre o painel para informar ou ajustar o saldo. */
  onAccount: () => void
  /** Mostra o convite para informar o saldo (quando ainda não há). */
  showHint: boolean
  onDismissHint: () => void
}

export function BalanceCard({ monthName, totals, account, onAccount, showHint, onDismissHint }: BalanceCardProps) {
  const mine = account?.mine ?? null
  const ready = totals !== undefined && account !== undefined
  const value = mine ? mine.cents : (totals?.balance ?? 0)
  return (
    <Card className="hero-surface relative overflow-hidden border-line-strong p-6">
      <div className="flex items-center justify-between gap-3">
        <Eyebrow>{mine ? (account?.shared ? 'Seu saldo em conta' : 'Saldo em conta') : `Saldo de ${monthName}`}</Eyebrow>
        {mine && (
          <button type="button" onClick={onAccount} className="-my-1.5 -mr-2 rounded-full px-2.5 py-1.5 text-caption font-medium text-accent transition-colors hover:bg-surface">
            Ajustar
          </button>
        )}
      </div>
      <div className="mt-3 min-h-12">
        {ready ? (
          <CountUp value={value} splitCents className={cn('block text-display', value < 0 && 'text-expense')} />
        ) : (
          <Skeleton className="h-11 w-56" />
        )}
      </div>
      {mine && totals && (
        <p className="mt-1 text-small text-fg-subtle">
          {capitalize(monthName)}:{' '}
          <span className={cn('tabular font-medium', totals.balance < 0 ? 'text-expense' : totals.balance > 0 ? 'text-income' : 'text-fg-muted')}>{formatBRL(totals.balance, { signed: true })}</span>
          {account && account.all.length > 1 && (
            <>
              {' · '}Juntos: <span className="tabular font-medium text-fg-muted">{formatBRL(account.total)}</span>
            </>
          )}
        </p>
      )}
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Flow icon={<ArrowDownLeft />} label="Entradas" value={totals?.income} tone="income" />
        <Flow icon={<ArrowUpRight />} label="Gastos" value={totals?.expense} tone="expense" />
      </div>
      {ready && !mine && showHint && (
        <div className="mt-3 flex items-center rounded-lg bg-bg/30 backdrop-blur-sm">
          <button type="button" onClick={onAccount} className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent [&_svg]:size-[18px]">
              <Landmark />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-small font-medium">Quanto tem na conta hoje?</span>
              <span className="block text-caption text-fg-subtle">Para acompanhar o saldo</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-fg-subtle" />
          </button>
          <button
            type="button"
            aria-label="Agora não"
            onClick={onDismissHint}
            className="mr-1.5 grid size-9 shrink-0 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-surface hover:text-fg"
          >
            <X className="size-4" />
          </button>
        </div>
      )}
    </Card>
  )
}

function Flow({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number | undefined; tone: 'income' | 'expense' }) {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-bg/30 p-3 backdrop-blur-sm">
      <span
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]',
          tone === 'income' ? 'bg-income-soft text-income' : 'bg-expense-soft text-expense',
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-caption text-fg-subtle">{label}</p>
        {value === undefined ? <Skeleton className="mt-1 h-4 w-20" /> : <CountUp value={value} className="block truncate text-small font-semibold" />}
      </div>
    </div>
  )
}

/* ── Gasto de hoje e do mês ───────────────────────────────── */

export function SpendTiles({
  today,
  month,
  comparison,
  dailyAverage,
}: {
  today: number | undefined
  month: number | undefined
  comparison: Comparison | undefined
  dailyAverage: number | undefined
}) {
  const up = comparison && comparison.delta > 0
  return (
    <div className="grid grid-cols-2 gap-3">
      <Card className="p-4">
        <p className="text-small text-fg-muted">Gasto hoje</p>
        {today === undefined ? <Skeleton className="mt-2 h-7 w-24" /> : <CountUp value={today} className="mt-1 block text-h2" />}
        <p className="mt-1 text-caption text-fg-subtle">
          {dailyAverage === undefined ? ' ' : `média ${formatBRL(dailyAverage, { hideZeroCents: true })}/dia`}
        </p>
      </Card>
      <Card className="p-4">
        <p className="text-small text-fg-muted">Gasto no mês</p>
        {month === undefined ? <Skeleton className="mt-2 h-7 w-24" /> : <CountUp value={month} className="mt-1 block text-h2" />}
        {comparison && comparison.ratio !== null ? (
          <p className={cn('mt-1 flex items-center gap-1 text-caption font-medium', up ? 'text-expense' : 'text-income')}>
            {up ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
            {formatPercent(comparison.ratio, { signed: true })}
            <span className="font-normal text-fg-subtle">vs mês passado</span>
          </p>
        ) : (
          <p className="mt-1 text-caption text-fg-subtle">sem comparação ainda</p>
        )}
      </Card>
    </div>
  )
}

/* ── Mini gráfico da semana ───────────────────────────────── */

const CHART_HEIGHT = 96

/**
 * Barras dos últimos 7 dias. Uma série só: hoje em destaque (violeta), os
 * outros dias em cinza. Tocar/passar o mouse numa barra mostra o valor.
 */
export function WeekChart({ days, today }: { days: DayPoint[] | undefined; today: string }) {
  const [active, setActive] = useState<number | null>(null)
  if (!days) {
    return (
      <Card>
        <CardTitle>Últimos 7 dias</CardTitle>
        <Skeleton className="h-[124px] w-full" />
      </Card>
    )
  }
  const max = Math.max(...days.map((d) => d.cents), 1)
  const total = days.reduce((a, d) => a + d.cents, 0)
  const focus = active !== null ? days[active] : null

  return (
    <Card>
      <CardTitle
        action={
          <span className="tabular text-small font-medium text-fg">
            {focus ? (
              <>
                <span className="font-normal text-fg-subtle">{capitalize(relativeDayLabel(focus.date, today))} · </span>
                {formatBRL(focus.cents)}
              </>
            ) : (
              formatBRL(total)
            )}
          </span>
        }
      >
        Últimos 7 dias
      </CardTitle>
      <div className="flex items-end justify-between gap-2" style={{ height: CHART_HEIGHT + 28 }} onPointerLeave={() => setActive(null)}>
        {days.map((d, i) => {
          const isToday = d.date === today
          const h = d.cents > 0 ? Math.max(6, (d.cents / max) * CHART_HEIGHT) : 2
          const weekday = WEEKDAYS_SHORT[parseISODate(d.date).getDay()]
          const highlighted = active === i
          return (
            <button
              key={d.date}
              type="button"
              className="group flex h-full flex-1 flex-col items-center justify-end gap-2 outline-none"
              onPointerEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onClick={() => setActive(active === i ? null : i)}
              aria-label={`${relativeDayLabel(d.date, today)}: ${formatBRL(d.cents)}`}
            >
              <motion.span
                className={cn(
                  'block w-full max-w-6 origin-bottom rounded-t-[4px] transition-colors',
                  isToday ? 'bg-accent' : highlighted ? 'bg-fg/35' : 'bg-fg/15',
                  d.cents === 0 && 'bg-line-strong',
                  'group-focus-visible:ring-2 group-focus-visible:ring-accent',
                )}
                style={{ height: h }}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.7, delay: 0.1 + i * 0.05, ease: ease.outExpo }}
              />
              <span className={cn('text-caption capitalize', isToday ? 'font-semibold text-fg' : 'text-fg-subtle')}>{weekday}</span>
            </button>
          )
        })}
      </div>
    </Card>
  )
}
