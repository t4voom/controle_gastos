import { motion } from 'framer-motion'
import { ArrowDownLeft, CalendarRange, PiggyBank, TrendingDown, TrendingUp } from 'lucide-react'
import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { MonthSwitcher } from '@/components/app/month-switcher'
import { PageHeader } from '@/components/app/page-header'
import { PersonPicker } from '@/components/app/person-picker'
import { PullToRefresh } from '@/components/app/pull-to-refresh'
import { TransactionItem } from '@/components/app/transaction-item'
import { Card, CardTitle, Eyebrow } from '@/components/ui/card'
import { CountUp } from '@/components/ui/count-up'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton, SkeletonList } from '@/components/ui/skeleton'
import { useCategoryMap, useRecurringList, useTransactions } from '@/db/hooks'
import { resolveCategory } from '@/domain/categories'
import {
  compareWithPreviousMonth,
  dailyAverage,
  elapsedDays,
  expensesByCategory,
  expensesByDay,
  isExpense,
  monthTransactions,
  previousCategoryTotals,
  projectMonthExpense,
  sumCents,
  topExpenses,
  topSlicesWithRest,
  totals,
} from '@/domain/stats'
import { cn } from '@/lib/cn'
import { addMonthKey, capitalize, monthKey, monthLabel, monthRange, todayISO } from '@/lib/dates'
import { formatBRL, formatPercent } from '@/lib/format'
import { useMonthParam } from '@/lib/use-month-param'
import { syncNow } from '@/sync/engine'
import { firstName, isShared, usePeople } from '@/sync/people'
import { useSheetsConfig } from '@/sync/useConfig'
import { spring } from '@/styles/motion'
import { useTransactionEditor } from '../transactions/TransactionEditor'
import { defaultFilters, filtersToParams } from '../transactions/filters'
import { CategoryDonut } from './CategoryDonut'
import { DailyBars } from './DailyBars'

const item = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0, transition: spring.smooth },
}

export default function SummaryPage() {
  const today = todayISO()
  const navigate = useNavigate()
  const [month, setMonth] = useMonthParam(today)
  const prevMonth = addMonthKey(month, -1)
  // useTransactions usa só as strings de início/fim como dependência.
  const txs = useTransactions({ start: monthRange(prevMonth).start, end: monthRange(month).end })
  const recurring = useRecurringList()
  const categoryMap = useCategoryMap()
  const { openEdit, deleteWithUndo } = useTransactionEditor()

  // Planilha compartilhada: "Todos · Eu · Ana" (em ?quem=).
  const [params, setParams] = useSearchParams()
  const people = usePeople()
  const meId = useSheetsConfig()?.user?.id ?? ''
  const shared = isShared(people) && !!meId
  const person = shared ? params.get('quem') || null : null
  const personName = person ? (person === meId ? 'você' : firstName(people.find((p) => p.id === person)?.name ?? '')) : ''
  const setPerson = (id: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (id) next.set('quem', id)
        else next.delete('quem')
        return next
      },
      { replace: true },
    )
  const scoped = useMemo(() => (txs && person ? txs.filter((t) => t.authorId === person) : txs), [txs, person])

  const isCurrent = month === monthKey(today)
  const isFuture = month > monthKey(today)
  const monthName = monthLabel(month, { withYear: false })
  const prevName = monthLabel(prevMonth, { withYear: false })

  const data = useMemo(() => {
    if (!scoped || !recurring) return undefined
    const txs = scoped
    const current = monthTransactions(txs, month)
    const t = totals(current)
    const all = expensesByCategory(current)
    const slices = topSlicesWithRest(all, 5)
    const previous = previousCategoryTotals(txs, month, today)
    const restIds = all.length > slices.length ? all.slice(5).map((s) => s.categoryId) : []
    const spentSoFar = sumCents(current.filter((x) => isExpense(x) && x.date <= today))
    const { start, end } = monthRange(month)
    return {
      count: current.length,
      totals: t,
      slices,
      previous,
      previousRest: restIds.reduce((acc, id) => acc + (previous.get(id) ?? 0), 0),
      days: expensesByDay(current, start, end),
      average: dailyAverage(spentSoFar, month, today),
      elapsed: elapsedDays(month, today),
      // Fixos não têm dono: na visão de uma pessoa, a projeção usa só os lançamentos dela.
      projection: projectMonthExpense(txs, person ? [] : recurring, month, today),
      comparison: compareWithPreviousMonth(txs, month, today),
      top: topExpenses(current, 5),
    }
  }, [scoped, recurring, month, today, person])

  const openCategory = (categoryId: string) =>
    navigate({ pathname: '/lancamentos', search: filtersToParams({ ...defaultFilters(today), month, categories: [categoryId], person }, today).toString() })

  const loading = !data || !categoryMap
  const resolve = (id: string) => resolveCategory(categoryMap ?? new Map(), id)

  return (
    <PullToRefresh onRefresh={() => syncNow()}>
      <PageHeader title="Resumo" />
      <MonthSwitcher month={month} onChange={setMonth} className="mb-4" />
      {shared && (
        <div className="mb-4 flex justify-center">
          <PersonPicker people={people} meId={meId} value={person} onChange={setPerson} />
        </div>
      )}

      <motion.div key={month} initial="initial" animate="animate" transition={{ staggerChildren: 0.05 }} className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 md:gap-4">
        {/* Total gasto + comparação */}
        <motion.div variants={item}>
          <Card className="hero-surface relative h-full overflow-hidden border-line-strong p-6">
            <Eyebrow>
              {isFuture ? 'Já agendado em' : 'Gastos em'} {monthName}
              {personName && ` · ${personName}`}
            </Eyebrow>
            <div className="mt-3 min-h-12">
              {loading ? <Skeleton className="h-11 w-48" /> : <CountUp value={data.totals.expense} splitCents className="block text-display" />}
            </div>
            <div className="mt-2 min-h-5">
              {!loading && <HeroComparison ratio={data.comparison.ratio} prevName={prevName} samePeriod={data.comparison.samePeriod} />}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <MiniStat icon={<ArrowDownLeft />} tone="income" label="Entradas" value={data?.totals.income} />
              <MiniStat icon={<PiggyBank />} tone={data && data.totals.balance < 0 ? 'expense' : 'neutral'} label="Saldo" value={data?.totals.balance} />
            </div>
          </Card>
        </motion.div>

        {/* Média e projeção */}
        <motion.div variants={item} className="grid grid-cols-2 gap-3 md:gap-4">
          <Tile
            label="Média diária"
            value={data?.average}
            caption={data ? (data.elapsed ? `em ${data.elapsed} ${data.elapsed === 1 ? 'dia' : 'dias'}` : 'mês ainda não começou') : undefined}
          />
          {isCurrent ? (
            <Tile label="Projeção do mês" value={data?.projection} caption="se continuar nesse ritmo" icon={<CalendarRange />} />
          ) : (
            <Tile label="Lançamentos" value={data?.count} caption={isFuture ? 'agendados' : 'no mês'} count />
          )}
          <Card className="col-span-2 p-4 md:flex md:flex-col md:justify-center">
            <MonthCompare
              loading={loading}
              current={data?.comparison.current ?? 0}
              previous={data?.comparison.previous ?? 0}
              monthName={monthName}
              prevName={prevName}
              cutDay={data?.comparison.samePeriod ? Number(today.slice(8, 10)) : null}
            />
          </Card>
        </motion.div>

        {!loading && data.count === 0 ? (
          <motion.div variants={item} className="md:col-span-2">
            <Card>
              <EmptyState
                icon={<CalendarRange />}
                title={`Nada lançado em ${monthName}`}
                description={isFuture ? 'Parcelas e fixos deste mês aparecem aqui quando chegar a hora.' : 'Os gráficos aparecem assim que houver lançamentos.'}
              />
            </Card>
          </motion.div>
        ) : (
          <>
            <motion.div variants={item} className="md:col-span-2">
              <Card className="pb-3">
                <CardTitle
                  action={data && data.average > 0 && <span className="tabular text-small text-fg-subtle">média {formatBRL(data.average, { hideZeroCents: true })}/dia</span>}
                >
                  Gastos por dia
                </CardTitle>
                {loading ? <Skeleton className="h-[188px] w-full" /> : <DailyBars days={data.days} today={today} average={data.average} />}
              </Card>
            </motion.div>

            <motion.div variants={item}>
              <Card className="h-full">
                <CardTitle>Por categoria</CardTitle>
                {loading ? (
                  <div className="flex flex-col items-center gap-5">
                    <Skeleton className="size-[184px] rounded-full" />
                    <SkeletonList rows={3} />
                  </div>
                ) : data.slices.length === 0 ? (
                  <p className="py-8 text-center text-small text-fg-subtle">Só entradas neste mês.</p>
                ) : (
                  <CategoryDonut
                    slices={data.slices}
                    total={data.totals.expense}
                    resolve={resolve}
                    previous={data.previous}
                    previousRest={data.previousRest}
                    onOpen={openCategory}
                  />
                )}
              </Card>
            </motion.div>

            <motion.div variants={item}>
              <Card className="h-full px-4 pb-2">
                <CardTitle className="px-1">Maiores gastos</CardTitle>
                {loading ? (
                  <SkeletonList rows={5} />
                ) : data.top.length === 0 ? (
                  <p className="py-8 text-center text-small text-fg-subtle">Nenhum gasto neste mês.</p>
                ) : (
                  <ol className="-mx-1">
                    {data.top.map((t) => (
                      <li key={t.id}>
                        <TransactionItem tx={t} category={resolve(t.categoryId)} onEdit={openEdit} onDelete={(tx) => deleteWithUndo([tx.id])} showDate />
                      </li>
                    ))}
                  </ol>
                )}
              </Card>
            </motion.div>
          </>
        )}
      </motion.div>
    </PullToRefresh>
  )
}

function HeroComparison({ ratio, prevName, samePeriod }: { ratio: number | null; prevName: string; samePeriod: boolean }) {
  if (ratio === null) return <p className="text-small text-fg-subtle">Sem gastos em {prevName} para comparar</p>
  const up = ratio > 0
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-small">
      <span className={cn('inline-flex items-center gap-1 font-medium', up ? 'text-expense' : 'text-income')}>
        {up ? <TrendingUp className="size-4" aria-hidden /> : <TrendingDown className="size-4" aria-hidden />}
        {formatPercent(ratio, { signed: true })}
      </span>
      <span className="text-fg-subtle">
        vs {prevName}
        {samePeriod && ' no mesmo período'}
      </span>
    </p>
  )
}

function MiniStat({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number | undefined; tone: 'income' | 'expense' | 'neutral' }) {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-bg/30 p-3 backdrop-blur-sm">
      <span
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]',
          tone === 'income' ? 'bg-income-soft text-income' : tone === 'expense' ? 'bg-expense-soft text-expense' : 'bg-accent-soft text-accent',
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-caption text-fg-subtle">{label}</p>
        {value === undefined ? (
          <Skeleton className="mt-1 h-4 w-20" />
        ) : (
          <CountUp value={value} className={cn('block truncate text-small font-semibold', tone === 'expense' && 'text-expense')} />
        )}
      </div>
    </div>
  )
}

function Tile({ label, value, caption, icon, count }: { label: string; value: number | undefined; caption?: string; icon?: React.ReactNode; count?: boolean }) {
  return (
    <Card className="p-4">
      <p className="flex items-center gap-1.5 text-small text-fg-muted [&_svg]:size-3.5">
        {label}
        {icon}
      </p>
      {value === undefined ? (
        <Skeleton className="mt-2 h-7 w-24" />
      ) : (
        <CountUp value={value} format={count ? (v) => String(Math.round(v)) : undefined} className="mt-1 block text-h2" />
      )}
      <p className="mt-1 text-caption text-fg-subtle">{caption ?? ' '}</p>
    </Card>
  )
}

/** Duas barras horizontais: este mês × mês anterior (mesmo período no mês atual). */
function MonthCompare({
  loading,
  current,
  previous,
  monthName,
  prevName,
  cutDay,
}: {
  loading: boolean
  current: number
  previous: number
  monthName: string
  prevName: string
  cutDay: number | null
}) {
  const max = Math.max(current, previous, 1)
  const delta = current - previous
  const rows = [
    { key: 'cur', label: capitalize(monthName), value: current, accent: true },
    { key: 'prev', label: capitalize(prevName), value: previous, accent: false },
  ]
  return (
    <div>
      <p className="mb-3 text-small text-fg-muted">
        Comparado a {prevName}
        {cutDay !== null && <span className="text-fg-subtle"> · até dia {cutDay}</span>}
      </p>
      <div className="space-y-2.5">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3">
            <span className="truncate text-caption text-fg-subtle">{r.label}</span>
            <div className="h-2 overflow-hidden rounded-full bg-surface">
              {!loading && (
                <motion.div
                  className={cn('h-full rounded-full', r.accent ? 'bg-accent' : 'bg-fg/25')}
                  initial={{ width: 0 }}
                  animate={{ width: `${(r.value / max) * 100}%` }}
                  transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                />
              )}
            </div>
            <span className="tabular min-w-20 text-right text-small font-medium">{loading ? '—' : formatBRL(r.value)}</span>
          </div>
        ))}
      </div>
      {!loading && previous > 0 && (
        <p className={cn('mt-3 text-small', delta > 0 ? 'text-expense' : delta < 0 ? 'text-income' : 'text-fg-subtle')}>
          {delta === 0 ? 'Mesmo valor do mês anterior.' : `${formatBRL(Math.abs(delta))} a ${delta > 0 ? 'mais' : 'menos'} que em ${prevName}.`}
        </p>
      )}
    </div>
  )
}
