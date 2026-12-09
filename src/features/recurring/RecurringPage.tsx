import { AnimatePresence, motion } from 'framer-motion'
import { CalendarClock, Pause, Plus, Repeat } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CategoryAvatar } from '@/components/app/category-avatar'
import { PageHeader } from '@/components/app/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { CountUp } from '@/components/ui/count-up'
import { EmptyState } from '@/components/ui/empty-state'
import { SkeletonList } from '@/components/ui/skeleton'
import { useCategoryMap, useRecurringList } from '@/db/hooks'
import { resolveCategory } from '@/domain/categories'
import { nextOccurrence, recurringMonthlyTotals } from '@/domain/recurring'
import { PAYMENT_LABELS, type Recurring } from '@/domain/types'
import { cn } from '@/lib/cn'
import { monthLabel, relativeDayLabel, todayISO } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { spring, tapSmall } from '@/styles/motion'
import { RecurringSheet } from './RecurringSheet'

export default function RecurringPage() {
  const today = todayISO()
  const items = useRecurringList()
  const categoryMap = useCategoryMap()
  const [sheet, setSheet] = useState<{ open: boolean; session: number; item: Recurring | null }>({ open: false, session: 0, item: null })
  const open = (item: Recurring | null) => setSheet((s) => ({ open: true, session: s.session + 1, item }))

  const sorted = useMemo(
    () => (items ? [...items].sort((a, b) => Number(b.active) - Number(a.active) || a.dayOfMonth - b.dayOfMonth || a.description.localeCompare(b.description)) : undefined),
    [items],
  )
  const sums = items ? recurringMonthlyTotals(items) : undefined
  const loading = !sorted || !categoryMap

  return (
    <>
      <PageHeader
        title="Fixos"
        eyebrow="Lançados sozinhos todo mês"
        actions={
          <Button size="icon" variant="accent-soft" aria-label="Novo fixo" onClick={() => open(null)}>
            <Plus />
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3">
        <Card className="p-4">
          <p className="text-small text-fg-muted">Gastos fixos</p>
          {sums ? <CountUp value={sums.expense} className="mt-1 block text-h2" /> : <span className="mt-1 block h-7" />}
          <p className="mt-1 text-caption text-fg-subtle">por mês</p>
        </Card>
        <Card className="p-4">
          <p className="text-small text-fg-muted">Entradas fixas</p>
          {sums ? <CountUp value={sums.income} className="mt-1 block text-h2 text-income" /> : <span className="mt-1 block h-7" />}
          <p className="mt-1 text-caption text-fg-subtle">
            {sums && sums.income > 0 ? `sobra ${formatBRL(sums.income - sums.expense, { hideZeroCents: true })} antes do variável` : 'por mês'}
          </p>
        </Card>
      </div>

      <Card className="mt-3 px-4 pb-2">
        <CardTitle className="px-1">Seus fixos</CardTitle>
        {loading ? (
          <SkeletonList rows={4} />
        ) : sorted.length === 0 ? (
          <EmptyState
            icon={<Repeat />}
            title="Nenhum fixo ainda"
            description="Aluguel, internet, assinaturas, salário… cadastre uma vez e o app lança todo mês, no dia certo."
            action={
              <Button size="sm" onClick={() => open(null)}>
                <Plus /> Criar fixo
              </Button>
            }
            className="py-6"
          />
        ) : (
          <ul className="-mx-1">
            <AnimatePresence initial={false}>
              {sorted.map((r) => {
                const category = resolveCategory(categoryMap, r.categoryId)
                const next = nextOccurrence(r, today)
                const ended = r.active && !next
                const meta = [
                  `Todo dia ${r.dayOfMonth}`,
                  r.payment ? PAYMENT_LABELS[r.payment] : null,
                  r.endMonth ? `até ${monthLabel(r.endMonth)}` : null,
                ].filter(Boolean)
                return (
                  <motion.li key={r.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.layout}>
                    <motion.button
                      type="button"
                      whileTap={tapSmall}
                      onClick={() => open(r)}
                      className={cn('flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left', !r.active && 'opacity-55')}
                    >
                      <CategoryAvatar category={category} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-medium">{r.description}</span>
                        <span className="block truncate text-small text-fg-subtle">{meta.join(' · ')}</span>
                        <span className="mt-0.5 flex items-center gap-1 text-caption text-fg-subtle">
                          {!r.active ? (
                            <>
                              <Pause className="size-3" aria-hidden /> Pausado
                            </>
                          ) : ended ? (
                            'Encerrado'
                          ) : (
                            next && (
                              <>
                                <CalendarClock className="size-3" aria-hidden /> Próximo: {relativeDayLabel(next, today)}
                              </>
                            )
                          )}
                        </span>
                      </span>
                      <span className={cn('tabular shrink-0 text-body font-semibold', r.type === 'income' ? 'text-income' : 'text-fg')}>
                        {formatBRL(r.amountCents, { signed: r.type === 'income' })}
                      </span>
                    </motion.button>
                  </motion.li>
                )
              })}
            </AnimatePresence>
          </ul>
        )}
      </Card>

      <RecurringSheet key={sheet.session} open={sheet.open} onClose={() => setSheet((s) => ({ ...s, open: false }))} item={sheet.item} />
    </>
  )
}
