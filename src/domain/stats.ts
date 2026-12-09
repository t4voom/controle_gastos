/**
 * Cálculos de resumo. Funções puras sobre listas de lançamentos — fáceis de
 * testar e reaproveitadas em Início, Resumo e Orçamentos.
 */
import { addDays, addMonthKey, eachDay, monthKey, monthRange } from '@/lib/dates'
import { occurrenceDate } from './recurring'
import type { ISODate, MonthKey, Recurring, Transaction } from './types'

export const isActive = (t: Transaction) => !t.deleted
export const isExpense = (t: Transaction) => !t.deleted && t.type === 'expense'
export const isIncome = (t: Transaction) => !t.deleted && t.type === 'income'

export function inMonth(t: Transaction, month: MonthKey): boolean {
  return t.date.startsWith(month)
}

export function sumCents(list: Transaction[]): number {
  return list.reduce((acc, t) => acc + t.amountCents, 0)
}

export interface Totals {
  income: number
  expense: number
  balance: number
  count: number
}

export function totals(list: Transaction[]): Totals {
  let income = 0
  let expense = 0
  let count = 0
  for (const t of list) {
    if (t.deleted) continue
    count++
    if (t.type === 'income') income += t.amountCents
    else expense += t.amountCents
  }
  return { income, expense, balance: income - expense, count }
}

export function monthTransactions(list: Transaction[], month: MonthKey): Transaction[] {
  return list.filter((t) => isActive(t) && inMonth(t, month))
}

export interface CategorySlice {
  categoryId: string
  cents: number
  share: number
  count: number
}

/** Gastos por categoria, do maior para o menor. */
export function expensesByCategory(list: Transaction[]): CategorySlice[] {
  const map = new Map<string, { cents: number; count: number }>()
  let total = 0
  for (const t of list) {
    if (!isExpense(t)) continue
    const cur = map.get(t.categoryId) ?? { cents: 0, count: 0 }
    cur.cents += t.amountCents
    cur.count++
    map.set(t.categoryId, cur)
    total += t.amountCents
  }
  return [...map.entries()]
    .map(([categoryId, v]) => ({ categoryId, cents: v.cents, count: v.count, share: total ? v.cents / total : 0 }))
    .sort((a, b) => b.cents - a.cents)
}

export interface DayPoint {
  date: ISODate
  cents: number
}

/** Gasto por dia entre duas datas (inclusive), com zeros nos dias vazios. */
export function expensesByDay(list: Transaction[], start: ISODate, end: ISODate): DayPoint[] {
  const map = new Map<ISODate, number>()
  for (const t of list) {
    if (!isExpense(t) || t.date < start || t.date > end) continue
    map.set(t.date, (map.get(t.date) ?? 0) + t.amountCents)
  }
  return eachDay(start, end).map((date) => ({ date, cents: map.get(date) ?? 0 }))
}

/** Últimos N dias até hoje (para o mini gráfico da semana). */
export function lastDays(list: Transaction[], today: ISODate, n = 7): DayPoint[] {
  return expensesByDay(list, addDays(today, -(n - 1)), today)
}

/** Dias "corridos" do mês para médias: mês atual → até hoje; passado → todos; futuro → 0. */
export function elapsedDays(month: MonthKey, today: ISODate): number {
  const { days } = monthRange(month)
  const current = monthKey(today)
  if (month < current) return days
  if (month > current) return 0
  return Number(today.slice(8, 10))
}

export function dailyAverage(expenseCents: number, month: MonthKey, today: ISODate): number {
  const elapsed = elapsedDays(month, today)
  return elapsed ? Math.round(expenseCents / elapsed) : 0
}

/**
 * Projeção de gasto até o fim do mês:
 *   gasto atual + média diária dos gastos variáveis × dias restantes
 *   + fixos de gasto que ainda vão cair neste mês.
 * Para meses que já acabaram, a projeção é o próprio total.
 */
export function projectMonthExpense(list: Transaction[], recurring: Recurring[], month: MonthKey, today: ISODate): number {
  const monthList = monthTransactions(list, month)
  const spent = sumCents(monthList.filter(isExpense))
  if (month !== monthKey(today)) return spent
  const { days } = monthRange(month)
  const elapsed = elapsedDays(month, today)
  const variable = sumCents(monthList.filter((t) => isExpense(t) && !t.recurringId && t.date <= today))
  const remainingDays = days - elapsed
  const upcomingFixed = recurring
    .filter((r) => r.active && !r.deleted && r.type === 'expense' && r.startMonth <= month && (!r.endMonth || r.endMonth >= month))
    .filter((r) => occurrenceDate(r, month) > today)
    .reduce((acc, r) => acc + r.amountCents, 0)
  const avg = elapsed ? variable / elapsed : 0
  return Math.round(spent + avg * remainingDays + upcomingFixed)
}

export interface Comparison {
  current: number
  previous: number
  delta: number
  /** Variação relativa (null quando não há base de comparação). */
  ratio: number | null
}

export function compare(current: number, previous: number): Comparison {
  return {
    current,
    previous,
    delta: current - previous,
    ratio: previous > 0 ? (current - previous) / previous : null,
  }
}

/**
 * Compara o gasto do mês com o mês anterior. No mês atual, compara com o
 * MESMO período do mês anterior (dia 1 até o mesmo dia), que é mais justo.
 */
export function compareWithPreviousMonth(list: Transaction[], month: MonthKey, today: ISODate): Comparison & { samePeriod: boolean } {
  const prevMonth = addMonthKey(month, -1)
  const isCurrent = month === monthKey(today)
  const cutDay = isCurrent ? Number(today.slice(8, 10)) : 31
  const sumUntil = (m: MonthKey) =>
    sumCents(list.filter((t) => isExpense(t) && inMonth(t, m) && Number(t.date.slice(8, 10)) <= cutDay))
  return { ...compare(sumUntil(month), sumUntil(prevMonth)), samePeriod: isCurrent }
}

export function topExpenses(list: Transaction[], n = 5): Transaction[] {
  return list
    .filter(isExpense)
    .sort((a, b) => b.amountCents - a.amountCents || b.date.localeCompare(a.date))
    .slice(0, n)
}

export type BudgetLevel = 'ok' | 'warn' | 'over'

export interface BudgetStatus {
  spent: number
  limit: number
  ratio: number
  remaining: number
  level: BudgetLevel
}

/** Amarelo a partir de 80%, vermelho quando passa do limite. */
export function budgetStatus(spent: number, limit: number): BudgetStatus {
  const ratio = limit > 0 ? spent / limit : spent > 0 ? Infinity : 0
  const level: BudgetLevel = ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok'
  return { spent, limit, ratio, remaining: limit - spent, level }
}

/** Agrupa por dia (mais recente primeiro) para a lista de lançamentos. */
export function groupByDay(list: Transaction[]): { date: ISODate; items: Transaction[]; expense: number; income: number }[] {
  const groups = new Map<ISODate, Transaction[]>()
  for (const t of list) {
    const arr = groups.get(t.date)
    if (arr) arr.push(t)
    else groups.set(t.date, [t])
  }
  return [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, items]) => {
      const sorted = items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      const t = totals(sorted)
      return { date, items: sorted, expense: t.expense, income: t.income }
    })
}

/**
 * Gastos por categoria no mês anterior. Se `month` é o mês atual, conta só
 * até o mesmo dia (comparação justa, igual a compareWithPreviousMonth).
 */
export function previousCategoryTotals(list: Transaction[], month: MonthKey, today: ISODate): Map<string, number> {
  const prev = addMonthKey(month, -1)
  const cutDay = month === monthKey(today) ? Number(today.slice(8, 10)) : 31
  const map = new Map<string, number>()
  for (const t of list) {
    if (!isExpense(t) || !inMonth(t, prev) || Number(t.date.slice(8, 10)) > cutDay) continue
    map.set(t.categoryId, (map.get(t.categoryId) ?? 0) + t.amountCents)
  }
  return map
}

export const REST_ID = '__demais__'

/** Mantém as N maiores fatias e junta o resto em "Demais" (gráfico legível). */
export function topSlicesWithRest(slices: CategorySlice[], n = 5): CategorySlice[] {
  if (slices.length <= n + 1) return slices
  const top = slices.slice(0, n)
  const rest = slices.slice(n)
  return [
    ...top,
    {
      categoryId: REST_ID,
      cents: sumOf(rest.map((s) => s.cents)),
      share: sumOf(rest.map((s) => s.share)),
      count: sumOf(rest.map((s) => s.count)),
    },
  ]
}

function sumOf(values: number[]): number {
  return values.reduce((a, b) => a + b, 0)
}

/** Média mensal de gasto por categoria nos N meses ANTERIORES a `month` (sugestão de orçamento). */
export function averageExpenseByCategory(list: Transaction[], month: MonthKey, n = 3): Map<string, number> {
  const months = new Set(Array.from({ length: n }, (_, i) => addMonthKey(month, -(i + 1))))
  const sums = new Map<string, number>()
  for (const t of list) {
    if (!isExpense(t) || !months.has(monthKey(t.date))) continue
    sums.set(t.categoryId, (sums.get(t.categoryId) ?? 0) + t.amountCents)
  }
  return new Map([...sums].map(([id, cents]) => [id, Math.round(cents / n)]))
}

/** Arredonda para cima no múltiplo "redondo" mais próximo (R$ 10, 50 ou 100). */
export function roundBudget(cents: number): number {
  if (cents <= 0) return 0
  const step = cents < 20000 ? 1000 : cents < 100000 ? 5000 : 10000
  return Math.ceil(cents / step) * step
}
