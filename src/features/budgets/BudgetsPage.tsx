import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, OctagonAlert, Pencil, Plus, Target } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CategoryAvatar } from '@/components/app/category-avatar'
import { MonthSwitcher } from '@/components/app/month-switcher'
import { PageHeader } from '@/components/app/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardTitle, Eyebrow } from '@/components/ui/card'
import { CountUp } from '@/components/ui/count-up'
import { EmptyState } from '@/components/ui/empty-state'
import { Progress } from '@/components/ui/progress'
import { Skeleton, SkeletonList } from '@/components/ui/skeleton'
import { useBudgets, useCategories, useCategoryMap, useSetting, useTransactions } from '@/db/hooks'
import { resolveCategory } from '@/domain/categories'
import { averageExpenseByCategory, budgetStatus, isExpense, monthTransactions, sumCents, type BudgetStatus } from '@/domain/stats'
import type { Category } from '@/domain/types'
import { cn } from '@/lib/cn'
import { addMonthKey, monthKey, monthLabel, monthRange, todayISO } from '@/lib/dates'
import { formatBRL, formatPercent } from '@/lib/format'
import { useMonthParam } from '@/lib/use-month-param'
import { spring } from '@/styles/motion'
import { BudgetSheet, type BudgetTarget } from './BudgetSheet'
import { TOTAL_BUDGET_KEY } from './keys'

const item = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0, transition: spring.smooth },
}

export default function BudgetsPage() {
  const today = todayISO()
  const [month, setMonth] = useMonthParam(today)
  const isCurrent = month === monthKey(today)
  // Mês exibido + 3 anteriores (para a sugestão de valor).
  const txs = useTransactions({ start: monthRange(addMonthKey(month, -3)).start, end: monthRange(month).end })
  const budgets = useBudgets()
  const categories = useCategories()
  const categoryMap = useCategoryMap()
  const totalSetting = useSetting(TOTAL_BUDGET_KEY)
  const [sheet, setSheet] = useState<{ open: boolean; session: number; target: BudgetTarget }>({
    open: false,
    session: 0,
    target: { kind: 'total' },
  })
  const open = (target: BudgetTarget) => setSheet((s) => ({ open: true, session: s.session + 1, target }))

  const totalLimit = Number(totalSetting ?? 0) || 0

  const data = useMemo(() => {
    if (!txs || !budgets || !categoryMap) return undefined
    const current = monthTransactions(txs, month).filter(isExpense)
    const spent = new Map<string, number>()
    for (const t of current) {
      const id = resolveCategory(categoryMap, t.categoryId).id
      spent.set(id, (spent.get(id) ?? 0) + t.amountCents)
    }
    const limits = new Map(budgets.filter((b) => !categoryMap.get(b.categoryId)?.deleted).map((b) => [b.categoryId, b.amountCents]))
    const rows = [...limits]
      .map(([categoryId, limit]) => ({ category: resolveCategory(categoryMap, categoryId), status: budgetStatus(spent.get(categoryId) ?? 0, limit) }))
      .sort((a, b) => b.status.ratio - a.status.ratio)
    const unbudgeted = [...spent]
      .filter(([id]) => !limits.has(id))
      .map(([id, cents]) => ({ category: resolveCategory(categoryMap, id), cents }))
      .sort((a, b) => b.cents - a.cents)
    const average = averageExpenseByCategory(txs, month, 3)
    return {
      spent,
      spentTotal: sumCents(current),
      limits,
      rows,
      unbudgeted,
      average,
      averageTotal: [...average.values()].reduce((a, b) => a + b, 0),
      budgetedSum: [...limits.values()].reduce((a, b) => a + b, 0),
    }
  }, [txs, budgets, categoryMap, month])

  const loading = !data || !categories || totalSetting === undefined
  const monthName = monthLabel(month, { withYear: false })
  const daysLeft = isCurrent ? monthRange(month).days - Number(today.slice(8, 10)) + 1 : 0

  return (
    <>
      <PageHeader
        title="Orçamentos"
        actions={
          <Button size="icon" variant="accent-soft" aria-label="Novo orçamento" onClick={() => open({ kind: 'category', categoryId: null })}>
            <Plus />
          </Button>
        }
      />
      <MonthSwitcher month={month} onChange={setMonth} className="mb-4" />

      <motion.div key={month} initial="initial" animate="animate" transition={{ staggerChildren: 0.05 }} className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 md:gap-4">
        <motion.div variants={item}>
          <TotalCard
            loading={loading}
            monthName={monthName}
            limit={totalLimit}
            spent={data?.spentTotal ?? 0}
            daysLeft={daysLeft}
            budgetedSum={data?.budgetedSum ?? 0}
            onEdit={() => open({ kind: 'total' })}
          />
        </motion.div>

        <motion.div variants={item} className="md:row-span-2">
          <Card className="h-full px-4 pb-3">
            <CardTitle className="px-1">Por categoria</CardTitle>
            {loading ? (
              <SkeletonList rows={4} />
            ) : data.rows.length === 0 ? (
              <EmptyState
                icon={<Target />}
                title="Nenhum orçamento por categoria"
                description="Defina um limite para Mercado, Lazer… e acompanhe quanto ainda pode gastar."
                action={
                  <Button size="sm" onClick={() => open({ kind: 'category', categoryId: null })}>
                    <Plus /> Criar orçamento
                  </Button>
                }
                className="py-6"
              />
            ) : (
              <ul className="space-y-1">
                <AnimatePresence initial={false}>
                  {data.rows.map(({ category, status }) => (
                    <motion.li key={category.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                      <BudgetRow category={category} status={status} onClick={() => open({ kind: 'category', categoryId: category.id })} />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </Card>
        </motion.div>

        {!loading && data.unbudgeted.length > 0 && (
          <motion.div variants={item}>
            <Card className="px-4 pb-3">
              <CardTitle className="px-1">Sem orçamento</CardTitle>
              <ul className="space-y-0.5">
                {data.unbudgeted.map(({ category, cents }) => (
                  <li key={category.id}>
                    <button
                      type="button"
                      onClick={() => open({ kind: 'category', categoryId: category.id })}
                      className="flex w-full items-center gap-3 rounded-md px-1 py-2 text-left transition-colors hover:bg-surface"
                    >
                      <CategoryAvatar category={category} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-small font-medium">{category.name}</span>
                        <span className="tabular text-caption text-fg-subtle">gastou {formatBRL(cents)}</span>
                      </span>
                      <span className="text-small font-medium text-accent">Definir</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          </motion.div>
        )}
      </motion.div>

      {data && categories && (
        <BudgetSheet
          key={sheet.session}
          open={sheet.open}
          onClose={() => setSheet((s) => ({ ...s, open: false }))}
          target={sheet.target}
          categories={categories}
          limits={data.limits}
          totalLimit={totalLimit}
          spent={data.spent}
          spentTotal={data.spentTotal}
          average={data.average}
          averageTotal={data.averageTotal}
        />
      )}
    </>
  )
}

const LEVEL_TEXT = { ok: 'text-fg-subtle', warn: 'text-warning', over: 'text-danger' } as const

/** Estado com ícone + texto (cor nunca sozinha). */
function StatusLine({ status, className }: { status: BudgetStatus; className?: string }) {
  const pct = formatPercent(Math.min(status.ratio, 9.99))
  return (
    <p className={cn('flex items-center gap-1.5 text-caption font-medium', LEVEL_TEXT[status.level], className)}>
      {status.level === 'over' ? (
        <OctagonAlert className="size-3.5" aria-hidden />
      ) : status.level === 'warn' ? (
        <AlertTriangle className="size-3.5" aria-hidden />
      ) : (
        <CheckCircle2 className="size-3.5" aria-hidden />
      )}
      {status.level === 'over'
        ? `Estourou ${formatBRL(-status.remaining)} · ${pct}`
        : status.level === 'warn'
          ? `Atenção: ${pct} usado · restam ${formatBRL(status.remaining)}`
          : `Restam ${formatBRL(status.remaining)} · ${pct} usado`}
    </p>
  )
}

function BudgetRow({ category, status, onClick }: { category: Category; status: BudgetStatus; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full rounded-lg px-1 py-2.5 text-left transition-colors hover:bg-surface">
      <div className="flex items-center gap-3">
        <CategoryAvatar category={category} size="sm" />
        <span className="min-w-0 flex-1 truncate text-body font-medium">{category.name}</span>
        <span className="tabular shrink-0 text-small">
          <span className="font-semibold text-fg">{formatBRL(status.spent)}</span>
          <span className="text-fg-subtle"> / {formatBRL(status.limit, { hideZeroCents: true })}</span>
        </span>
      </div>
      <div className="mt-2.5 pl-11">
        <Progress value={status.ratio} level={status.level} />
        <StatusLine status={status} className="mt-1.5" />
      </div>
    </button>
  )
}

function TotalCard({
  loading,
  monthName,
  limit,
  spent,
  daysLeft,
  budgetedSum,
  onEdit,
}: {
  loading: boolean
  monthName: string
  limit: number
  spent: number
  daysLeft: number
  budgetedSum: number
  onEdit: () => void
}) {
  if (loading) {
    return (
      <Card className="p-6">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-4 h-10 w-48" />
        <Skeleton className="mt-6 h-2 w-full" />
      </Card>
    )
  }
  if (!limit) {
    return (
      <Card className="hero-surface border-line-strong p-6">
        <Eyebrow>Orçamento geral</Eyebrow>
        <p className="mt-3 text-h2">Quanto quer gastar por mês?</p>
        <p className="mt-1.5 text-small text-fg-muted">
          Defina um teto para o total de gastos. Em {monthName} você já gastou <span className="tabular text-fg">{formatBRL(spent)}</span>.
        </p>
        <Button className="mt-5" onClick={onEdit}>
          <Target /> Definir limite mensal
        </Button>
      </Card>
    )
  }
  const status = budgetStatus(spent, limit)
  const perDay = daysLeft > 0 && status.remaining > 0 ? Math.floor(status.remaining / daysLeft) : 0
  return (
    <Card className="hero-surface relative border-line-strong p-6">
      <div className="flex items-start justify-between gap-3">
        <Eyebrow>Orçamento de {monthName}</Eyebrow>
        <Button variant="ghost" size="icon-sm" aria-label="Editar orçamento geral" onClick={onEdit} className="-mt-2 -mr-2">
          <Pencil />
        </Button>
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <CountUp value={spent} className={cn('text-display', status.level === 'over' && 'text-danger')} />
      </div>
      <p className="tabular mt-1 text-small text-fg-subtle">de {formatBRL(limit)}</p>
      <Progress value={status.ratio} level={status.level} className="mt-5 h-2.5" />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <StatusLine status={status} />
        {perDay > 0 && <p className="tabular text-caption text-fg-subtle">≈ {formatBRL(perDay)}/dia até o fim do mês</p>}
      </div>
      {budgetedSum > limit && (
        <p className="mt-3 rounded-md bg-warning-soft px-3 py-2 text-caption text-warning">
          A soma dos orçamentos por categoria ({formatBRL(budgetedSum)}) passa do limite geral.
        </p>
      )}
    </Card>
  )
}
