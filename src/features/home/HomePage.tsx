import { AnimatePresence, motion } from 'framer-motion'
import { ChevronRight, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { PullToRefresh } from '@/components/app/pull-to-refresh'
import { SyncIndicator } from '@/components/app/sync-indicator'
import { TransactionItem } from '@/components/app/transaction-item'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { SkeletonList } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { useCategoryMap, useRecentTransactions, useTransactions } from '@/db/hooks'
import { loadSampleData } from '@/db/sample'
import { resolveCategory } from '@/domain/categories'
import { compareWithPreviousMonth, dailyAverage, isExpense, lastDays, monthTransactions, sumCents, totals } from '@/domain/stats'
import { addMonthKey, capitalize, greeting, monthKey, monthLabel, monthRange, todayISO } from '@/lib/dates'
import { dismissBalanceHint, isBalanceHintDismissed } from '@/features/balance/hint'
import { StartBalanceSheet } from '@/features/balance/StartBalanceSheet'
import { useAccountBalance } from '@/features/balance/useAccountBalance'
import { syncNow } from '@/sync/engine'
import { spring } from '@/styles/motion'
import { useTransactionEditor } from '../transactions/TransactionEditor'
import { BalanceCard, SpendTiles, WeekChart } from './HomeCards'
import { QuickEntry } from './QuickEntry'

const item = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0, transition: spring.smooth },
}

export default function HomePage() {
  const today = todayISO()
  const month = monthKey(today)
  const range = useMemo(() => ({ start: monthRange(addMonthKey(month, -1)).start, end: monthRange(month).end }), [month])
  const txs = useTransactions(range)
  const recent = useRecentTransactions(6, today)
  const categories = useCategoryMap()
  const { openEdit, deleteWithUndo } = useTransactionEditor()
  const [loadingSample, setLoadingSample] = useState(false)
  const account = useAccountBalance(today)
  const [balanceOpen, setBalanceOpen] = useState(false)
  const [hintDismissed, setHintDismissed] = useState(isBalanceHintDismissed)

  const stats = useMemo(() => {
    if (!txs) return undefined
    const current = monthTransactions(txs, month)
    const t = totals(current)
    return {
      totals: t,
      today: sumCents(txs.filter((x) => isExpense(x) && x.date === today)),
      week: lastDays(txs, today, 7),
      comparison: compareWithPreviousMonth(txs, month, today),
      dailyAverage: dailyAverage(sumCents(current.filter((x) => isExpense(x) && x.date <= today)), month, today),
    }
  }, [txs, month, today])

  const monthName = monthLabel(month, { withYear: false })

  return (
    <PullToRefresh onRefresh={() => syncNow()}>
      <header className="flex items-center justify-between gap-3 pt-5 pb-4">
        <div>
          <p className="text-small text-fg-subtle">{greeting()}</p>
          <h1 className="text-h1">{capitalize(monthName)}</h1>
        </div>
        <SyncIndicator />
      </header>

      <motion.div initial="initial" animate="animate" transition={{ staggerChildren: 0.05 }} className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 md:gap-4">
        <motion.div variants={item} className="md:col-span-2">
          <QuickEntry />
        </motion.div>

        <motion.div variants={item}>
          <BalanceCard
            monthName={monthName}
            totals={stats?.totals}
            account={account}
            onAccount={() => setBalanceOpen(true)}
            showHint={!hintDismissed}
            onDismissHint={() => {
              dismissBalanceHint()
              setHintDismissed(true)
              toast({ title: 'Tudo bem', description: 'Dá para informar o saldo depois em Configurações.', variant: 'info' })
            }}
          />
        </motion.div>

        <motion.div variants={item} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 md:gap-4">
          <SpendTiles today={stats?.today} month={stats?.totals.expense} comparison={stats?.comparison} dailyAverage={stats?.dailyAverage} />
          <WeekChart days={stats?.week} today={today} />
        </motion.div>

        <motion.div variants={item} className="md:col-span-2">
          <Card className="px-4 pb-2">
            <CardTitle
              className="px-1"
              action={
                <Link to="/lancamentos" className="flex items-center gap-0.5 text-small font-medium text-accent">
                  Ver todos <ChevronRight className="size-4" />
                </Link>
              }
            >
              Últimos lançamentos
            </CardTitle>
            {!recent || !categories ? (
              <SkeletonList rows={3} />
            ) : recent.length === 0 ? (
              <EmptyState
                icon={<Sparkles />}
                title="Nenhum lançamento ainda"
                description='Digite no campo acima, por exemplo "25 gasolina", e aperte Enter.'
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={loadingSample}
                    onClick={async () => {
                      setLoadingSample(true)
                      const n = await loadSampleData()
                      setLoadingSample(false)
                      toast({ title: 'Dados de exemplo carregados', description: `${n} lançamentos criados. Remova em Configurações.` })
                    }}
                  >
                    Carregar dados de exemplo
                  </Button>
                }
              />
            ) : (
              <ul className="-mx-1">
                <AnimatePresence initial={false} mode="popLayout">
                  {recent.map((t) => (
                    <motion.li
                      key={t.id}
                      layout
                      initial={{ opacity: 0, scale: 0.96, y: -8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, x: -60, transition: { duration: 0.2 } }}
                      transition={spring.layout}
                    >
                      <TransactionItem
                        tx={t}
                        category={resolveCategory(categories, t.categoryId)}
                        onEdit={openEdit}
                        onDelete={(tx) => deleteWithUndo([tx.id])}
                        showDate
                      />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </Card>
        </motion.div>
      </motion.div>

      <StartBalanceSheet open={balanceOpen} onClose={() => setBalanceOpen(false)} today={today} current={account?.mine ?? null} shared={account?.shared} />
    </PullToRefresh>
  )
}
