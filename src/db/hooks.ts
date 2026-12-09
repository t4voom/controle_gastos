/**
 * Hooks de leitura reativa. Retornam `undefined` enquanto carregam (a UI
 * mostra skeletons) e se atualizam sozinhos a cada gravação no IndexedDB.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import type { Budget, Category, ISODate, Recurring, Transaction } from '@/domain/types'
import { db } from './schema'

export function useCategories(): Category[] | undefined {
  return useLiveQuery(async () => (await db.categories.orderBy('order').toArray()).filter((c) => !c.deleted), [])
}

/** Inclui excluídas: necessário para exibir lançamentos antigos. */
export function useCategoryMap(): Map<string, Category> | undefined {
  const all = useLiveQuery(() => db.categories.toArray(), [])
  return useMemo(() => (all ? new Map(all.map((c) => [c.id, c])) : undefined), [all])
}

/** Lançamentos ativos (não excluídos) num intervalo de datas, mais recentes primeiro. */
export function useTransactions(range?: { start?: ISODate; end?: ISODate }): Transaction[] | undefined {
  const start = range?.start ?? '0000-01-01'
  const end = range?.end ?? '9999-12-31'
  return useLiveQuery(
    async () => {
      const list = await db.transactions.where('date').between(start, end, true, true).reverse().sortBy('date')
      return list.filter((t) => !t.deleted)
    },
    [start, end],
  )
}

/** Últimos lançamentos até hoje (parcelas futuras não entram). */
export function useRecentTransactions(limit = 6, today: ISODate): Transaction[] | undefined {
  return useLiveQuery(async () => {
    const list = await db.transactions
      .where('date')
      .belowOrEqual(today)
      .reverse()
      .filter((t) => !t.deleted)
      .limit(limit * 4)
      .toArray()
    return list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).slice(0, limit)
  }, [limit, today])
}

export function useBudgets(): Budget[] | undefined {
  return useLiveQuery(async () => (await db.budgets.toArray()).filter((b) => !b.deleted), [])
}

export function useRecurringList(): Recurring[] | undefined {
  return useLiveQuery(async () => (await db.recurring.toArray()).filter((r) => !r.deleted), [])
}

export function useSetting(key: string): string | null | undefined {
  return useLiveQuery(async () => {
    const s = await db.settings.get(key)
    return s && !s.deleted ? s.value : null
  }, [key])
}

export function usePendingCount(): number {
  return useLiveQuery(() => db.outbox.count(), []) ?? 0
}
