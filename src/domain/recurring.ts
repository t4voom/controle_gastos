import { addMonthKey, compareMonth, daysInMonth, monthKey } from '@/lib/dates'
import type { ISODate, MonthKey, Recurring, Transaction } from './types'

/** Quantos meses para trás o app gera, no máximo (evita avalanches de lançamentos). */
export const MAX_BACKFILL_MONTHS = 24

/** Id determinístico: dois aparelhos geram o MESMO lançamento, nunca duplicado. */
export function recurringTxId(recurringId: string, month: MonthKey): string {
  return `rec-${recurringId}-${month}`
}

export function occurrenceDate(rec: Pick<Recurring, 'dayOfMonth'>, month: MonthKey): ISODate {
  const [y, m] = month.split('-').map(Number)
  const day = Math.min(Math.max(1, rec.dayOfMonth), daysInMonth(y, m))
  return `${month}-${String(day).padStart(2, '0')}`
}

/** Próxima data em que o fixo será lançado (a partir de hoje, inclusive). */
export function nextOccurrence(rec: Recurring, today: ISODate): ISODate | null {
  if (!rec.active || rec.deleted) return null
  let month = compareMonth(rec.startMonth, monthKey(today)) > 0 ? rec.startMonth : monthKey(today)
  for (let i = 0; i < 2; i++) {
    if (rec.endMonth && compareMonth(month, rec.endMonth) > 0) return null
    const date = occurrenceDate(rec, month)
    if (date >= today) return date
    month = addMonthKey(month, 1)
  }
  return null
}

/**
 * Lançamentos de um fixo que já venceram (data ≤ hoje) e ainda não existem.
 * `existingIds` deve incluir também os excluídos: se a pessoa apagou o
 * lançamento de um mês, ele não volta.
 */
export function dueRecurringTransactions(rec: Recurring, today: ISODate, existingIds: Set<string>): Transaction[] {
  if (!rec.active || rec.deleted || rec.amountCents <= 0) return []
  const current = monthKey(today)
  const earliest = addMonthKey(current, -MAX_BACKFILL_MONTHS)
  let month = compareMonth(rec.startMonth, earliest) < 0 ? earliest : rec.startMonth
  const out: Transaction[] = []
  while (compareMonth(month, current) <= 0) {
    if (rec.endMonth && compareMonth(month, rec.endMonth) > 0) break
    const date = occurrenceDate(rec, month)
    const id = recurringTxId(rec.id, month)
    if (date <= today && !existingIds.has(id)) {
      // Carimbo fixo na data do lançamento: qualquer edição feita pela pessoa
      // (em qualquer aparelho) é mais recente e vence no LWW.
      const stamp = `${date}T00:00:00.000Z`
      out.push({
        id,
        date,
        description: rec.description,
        amountCents: rec.amountCents,
        type: rec.type,
        categoryId: rec.categoryId,
        payment: rec.payment,
        installmentIndex: null,
        installmentTotal: null,
        groupId: null,
        recurringId: rec.id,
        note: '',
        createdAt: stamp,
        updatedAt: stamp,
        deleted: false,
      })
    }
    month = addMonthKey(month, 1)
  }
  return out
}

/** Valor mensal somado dos fixos ativos, separado por tipo. */
export function recurringMonthlyTotals(items: Recurring[]): { expense: number; income: number } {
  let expense = 0
  let income = 0
  for (const r of items) {
    if (!r.active || r.deleted) continue
    if (r.type === 'income') income += r.amountCents
    else expense += r.amountCents
  }
  return { expense, income }
}
