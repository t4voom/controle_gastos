import { AnimatePresence, motion } from 'framer-motion'
import { Plus, ReceiptText, Search, SearchX, SlidersHorizontal, X } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { MonthSwitcher } from '@/components/app/month-switcher'
import { PageHeader } from '@/components/app/page-header'
import { PullToRefresh } from '@/components/app/pull-to-refresh'
import { TransactionItem } from '@/components/app/transaction-item'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton, SkeletonList } from '@/components/ui/skeleton'
import { useCategories, useCategoryMap, useTransactions } from '@/db/hooks'
import { resolveCategory } from '@/domain/categories'
import { groupByDay, totals } from '@/domain/stats'
import { PAYMENT_LABELS, type Transaction } from '@/domain/types'
import { cn } from '@/lib/cn'
import { dayHeaderLabel, todayISO } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { syncNow } from '@/sync/engine'
import { firstName, usePeople } from '@/sync/people'
import { useSheetsConfig } from '@/sync/useConfig'
import { useTransactionEditor } from './TransactionEditor'
import { FiltersSheet } from './FiltersSheet'
import { activeFilterCount, applyFilters, defaultFilters, filtersFromParams, filtersToParams, periodLabel, type TxFilters } from './filters'

/** Quantos itens renderizar por vez (o resto entra ao rolar). */
const PAGE = 40

export default function TransactionsPage() {
  const today = todayISO()
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => filtersFromParams(params, today), [params, today])
  const deferred = useDeferredValue(filters)
  const all = useTransactions()
  const categoryMap = useCategoryMap()
  const categories = useCategories()
  const { openNew, openEdit, deleteWithUndo } = useTransactionEditor()
  const [sheet, setSheet] = useState({ open: false, session: 0 })
  const people = usePeople()
  const meId = useSheetsConfig()?.user?.id

  const update = (next: TxFilters, replace = false) => setParams(filtersToParams(next, today), { replace })
  const patch = (p: Partial<TxFilters>, replace = false) => update({ ...filters, ...p }, replace)

  const filtered = useMemo(
    () => (all && categoryMap ? applyFilters(all, deferred, categoryMap, today) : undefined),
    [all, categoryMap, deferred, today],
  )
  const groups = useMemo(() => (filtered ? groupByDay(filtered) : undefined), [filtered])
  const sums = useMemo(() => (filtered ? totals(filtered) : undefined), [filtered])

  // Renderização incremental: recomeça do zero quando os filtros mudam.
  const filterKey = filtersToParams(deferred, today).toString()
  const [limit, setLimit] = useState({ key: filterKey, n: PAGE })
  const shown = limit.key === filterKey ? limit.n : PAGE
  const sentinel = useRef<HTMLDivElement>(null)
  const hasMore = (filtered?.length ?? 0) > shown

  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasMore) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setLimit({ key: filterKey, n: shown + PAGE })
    }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, filterKey, shown])

  const visibleGroups = useMemo(() => {
    if (!groups) return undefined
    const out: typeof groups = []
    let left = shown
    for (const g of groups) {
      if (left <= 0) break
      out.push(g.items.length > left ? { ...g, items: g.items.slice(0, left) } : g)
      left -= g.items.length
    }
    return out
  }, [groups, shown])

  const badge = activeFilterCount(filters, today)
  const loading = !visibleGroups || !categoryMap
  const noData = all?.length === 0
  const singleCategory = filters.categories.length === 1 ? filters.categories[0] : undefined

  // Chips dos filtros ligados, cada um com seu "x".
  const chips: { key: string; label: React.ReactNode; color?: string; onRemove: () => void }[] = []
  if (filters.period !== 'mes') chips.push({ key: 'period', label: periodLabel(filters, today), onRemove: () => patch({ period: 'mes', month: defaultFilters(today).month }) })
  if (filters.type) chips.push({ key: 'type', label: filters.type === 'income' ? 'Entradas' : 'Gastos', onRemove: () => patch({ type: null }) })
  for (const id of filters.categories) {
    const c = categoryMap?.get(id)
    chips.push({
      key: `cat-${id}`,
      label: c ? `${c.emoji} ${c.name}` : 'Categoria',
      color: c?.color,
      onRemove: () => patch({ categories: filters.categories.filter((x) => x !== id) }),
    })
  }
  if (filters.person) {
    const who = people.find((p) => p.id === filters.person)
    const label = filters.person === meId ? 'Meus lançamentos' : `Lançados por ${who ? firstName(who.name) : 'outra pessoa'}`
    chips.push({ key: 'person', label, onRemove: () => patch({ person: null }) })
  }
  for (const p of filters.payments) chips.push({ key: `pag-${p}`, label: PAYMENT_LABELS[p], onRemove: () => patch({ payments: filters.payments.filter((x) => x !== p) }) })

  const onDelete = (tx: Transaction) => deleteWithUndo([tx.id])

  return (
    <PullToRefresh onRefresh={() => syncNow()}>
      <PageHeader
        title="Lançamentos"
        actions={
          <Button size="icon" variant="accent-soft" aria-label="Novo lançamento" onClick={() => openNew({ categoryId: singleCategory, type: filters.type ?? undefined })}>
            <Plus />
          </Button>
        }
      />

      {/* Busca + filtros: grudam no topo ao rolar. */}
      <div
        className="sticky z-20 -mx-4 bg-bg/85 px-4 pt-1 pb-3 backdrop-blur-xl before:absolute before:inset-x-0 before:bottom-full before:h-[env(safe-area-inset-top)] before:bg-bg/85 before:backdrop-blur-xl md:-mx-8 md:px-8"
        style={{ top: 'env(safe-area-inset-top)' }}
      >
        <div className="flex items-center gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Buscar lançamentos</span>
            <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-fg-subtle" />
            <input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              value={filters.q}
              onChange={(e) => patch({ q: e.target.value }, true)}
              placeholder="Buscar lançamentos"
              className="h-11 w-full rounded-full border border-line bg-surface pr-10 pl-11 text-body text-fg outline-none placeholder:text-fg-subtle focus:border-accent/60 focus:ring-4 focus:ring-accent/15 [&::-webkit-search-cancel-button]:hidden"
            />
            {filters.q && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => patch({ q: '' }, true)}
                className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-fg-subtle hover:bg-surface-2 hover:text-fg"
              >
                <X className="size-4" />
              </button>
            )}
          </label>
          <Button
            variant={badge ? 'accent-soft' : 'secondary'}
            size="icon"
            aria-label={badge ? `Filtros (${badge} ativos)` : 'Filtros'}
            onClick={() => setSheet((s) => ({ open: true, session: s.session + 1 }))}
          >
            <SlidersHorizontal />
            <AnimatePresence>
              {badge > 0 && (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  exit={{ scale: 0 }}
                  className="tabular absolute -top-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-accent text-[11px] font-semibold text-accent-fg"
                >
                  {badge}
                </motion.span>
              )}
            </AnimatePresence>
          </Button>
        </div>

        {chips.length > 0 && (
          <div className="no-scrollbar -mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4 md:-mx-8 md:px-8">
            {chips.map((c) => (
              <Chip key={c.key} selected color={c.color} onClick={c.onRemove} aria-label={`Remover filtro ${typeof c.label === 'string' ? c.label : ''}`} className="h-8 pr-2.5">
                {c.label}
                <X className="size-3.5 opacity-70" />
              </Chip>
            ))}
            {chips.length > 1 && (
              <Chip onClick={() => update({ ...defaultFilters(today), q: filters.q })} className="h-8">
                Limpar tudo
              </Chip>
            )}
          </div>
        )}
      </div>

      {filters.period === 'mes' && <MonthSwitcher month={filters.month} onChange={(month) => patch({ month })} className="mt-1 mb-3" />}

      {/* Resumo do que está na tela. */}
      {loading ? (
        <Skeleton className="mb-2 h-14 rounded-lg" />
      ) : (
        !noData && (
          <div className="mb-1 flex items-center justify-between gap-3 rounded-lg border border-line bg-elevated px-4 py-3">
            <p className="text-small text-fg-subtle">
              <span className="tabular font-medium text-fg">{filtered?.length ?? 0}</span> {filtered?.length === 1 ? 'lançamento' : 'lançamentos'}
            </p>
            <div className="flex items-center gap-4 text-small">
              {(sums?.income ?? 0) > 0 && <span className="tabular font-medium text-income">{formatBRL(sums?.income ?? 0, { signed: true })}</span>}
              <span className="tabular font-medium text-fg">{formatBRL(-(sums?.expense ?? 0))}</span>
            </div>
          </div>
        )
      )}

      {loading ? (
        <div className="mt-5 space-y-3">
          <Skeleton className="h-4 w-32" />
          <SkeletonList rows={5} />
        </div>
      ) : noData ? (
        <EmptyState
          icon={<ReceiptText />}
          title="Nenhum lançamento ainda"
          description='Use a entrada rápida no Início ("25 gasolina") ou o botão +.'
          action={
            <Button size="sm" onClick={() => openNew()}>
              <Plus /> Novo lançamento
            </Button>
          }
        />
      ) : visibleGroups.length === 0 ? (
        <EmptyState
          icon={<SearchX />}
          title="Nada encontrado"
          description={filters.q ? `Nenhum lançamento com "${filters.q}" neste filtro.` : 'Nenhum lançamento com esses filtros.'}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {filters.period !== 'tudo' && (
                <Button size="sm" variant="secondary" onClick={() => patch({ period: 'tudo' })}>
                  Buscar em todo o período
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => update(defaultFilters(today))}>
                Limpar filtros
              </Button>
            </div>
          }
        />
      ) : (
        <motion.div key={filterKey} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
          <AnimatePresence initial={false}>
            {visibleGroups.map((g) => {
              const future = g.date > today
              return (
                <motion.section
                  key={g.date}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.22 }}
                  className="overflow-hidden"
                >
                  <header className="flex items-baseline justify-between gap-3 px-1 pt-5 pb-2">
                    <h2 className={cn('text-small font-medium', future ? 'text-fg-subtle' : 'text-fg-muted')}>
                      {dayHeaderLabel(g.date, today)}
                      {future && <span className="ml-1.5 rounded-full bg-surface px-2 py-0.5 text-caption text-fg-subtle">agendado</span>}
                    </h2>
                    <p className="tabular flex gap-3 text-small text-fg-subtle">
                      {g.income > 0 && <span className="text-income">{formatBRL(g.income, { signed: true })}</span>}
                      {g.expense > 0 && <span>{formatBRL(-g.expense)}</span>}
                    </p>
                  </header>
                  <ul className={cn('rounded-xl border border-line bg-elevated p-2 shadow-card', future && 'opacity-75')}>
                    <AnimatePresence initial={false}>
                      {g.items.map((t) => (
                        <motion.li
                          key={t.id}
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0, transition: { duration: 0.2 } }}
                          transition={{ duration: 0.22 }}
                          className="overflow-hidden"
                        >
                          <TransactionItem tx={t} category={resolveCategory(categoryMap, t.categoryId)} onEdit={openEdit} onDelete={onDelete} />
                        </motion.li>
                      ))}
                    </AnimatePresence>
                  </ul>
                </motion.section>
              )
            })}
          </AnimatePresence>
          {hasMore && (
            <div ref={sentinel} className="pt-5">
              <SkeletonList rows={2} />
            </div>
          )}
        </motion.div>
      )}

      {categories && categoryMap && all && (
        <FiltersSheet
          key={sheet.session}
          open={sheet.open}
          onClose={() => setSheet((s) => ({ ...s, open: false }))}
          filters={filters}
          onApply={(f) => {
            update(f)
            setSheet((s) => ({ ...s, open: false }))
          }}
          transactions={all}
          categories={categories}
          categoryMap={categoryMap}
          today={today}
        />
      )}
    </PullToRefresh>
  )
}
