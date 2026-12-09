import { describe, expect, it } from 'vitest'
import type { Recurring, Transaction } from './types'
import {
  averageExpenseByCategory,
  roundBudget,
  budgetStatus,
  compare,
  compareWithPreviousMonth,
  dailyAverage,
  elapsedDays,
  expensesByCategory,
  groupByDay,
  lastDays,
  previousCategoryTotals,
  REST_ID,
  projectMonthExpense,
  topExpenses,
  topSlicesWithRest,
  totals,
} from './stats'

let seq = 0
function tx(date: string, amountCents: number, extra: Partial<Transaction> = {}): Transaction {
  seq++
  return {
    id: `t${seq}`,
    date,
    description: 'x',
    amountCents,
    type: 'expense',
    categoryId: 'cat-outros',
    payment: null,
    installmentIndex: null,
    installmentTotal: null,
    groupId: null,
    recurringId: null,
    note: '',
    createdAt: `2026-01-01T00:00:${String(seq % 60).padStart(2, '0')}.000Z`,
    updatedAt: '2026-01-01T00:00:00.000Z',
    deleted: false,
    ...extra,
  }
}

describe('estatísticas', () => {
  const list = [
    tx('2026-12-01', 1000, { categoryId: 'a' }),
    tx('2026-12-02', 3000, { categoryId: 'b' }),
    tx('2026-12-02', 500000, { type: 'income', categoryId: 'cat-salario' }),
    tx('2026-12-08', 2000, { categoryId: 'a' }),
    tx('2026-12-08', 9999, { deleted: true }),
    tx('2026-11-03', 4000, { categoryId: 'a' }),
  ]

  it('totais ignoram excluídos', () => {
    expect(totals(list.filter((t) => t.date.startsWith('2026-12')))).toEqual({ income: 500000, expense: 6000, balance: 494000, count: 4 })
  })

  it('gastos por categoria com participação', () => {
    const slices = expensesByCategory(list.filter((t) => t.date.startsWith('2026-12')))
    expect(slices.map((s) => [s.categoryId, s.cents])).toEqual([
      ['a', 3000],
      ['b', 3000],
    ])
    expect(slices[0].share).toBeCloseTo(0.5)
  })

  it('últimos 7 dias com zeros', () => {
    const days = lastDays(list, '2026-12-09')
    expect(days).toHaveLength(7)
    expect(days[0].date).toBe('2026-12-03')
    expect(days.find((d) => d.date === '2026-12-08')?.cents).toBe(2000)
    expect(days.find((d) => d.date === '2026-12-04')?.cents).toBe(0)
  })

  it('dias corridos e média diária', () => {
    expect(elapsedDays('2026-12', '2026-12-09')).toBe(9)
    expect(elapsedDays('2026-11', '2026-12-09')).toBe(30)
    expect(elapsedDays('2027-01', '2026-12-09')).toBe(0)
    expect(dailyAverage(9000, '2026-12', '2026-12-09')).toBe(1000)
  })

  it('compara com o mesmo período do mês anterior', () => {
    const c = compareWithPreviousMonth(list, '2026-12', '2026-12-09')
    expect(c.samePeriod).toBe(true)
    expect(c.current).toBe(6000)
    expect(c.previous).toBe(4000)
    expect(c.ratio).toBeCloseTo(0.5)
    expect(compare(100, 0).ratio).toBeNull()
  })

  it('projeção soma média variável e fixos que ainda vão cair', () => {
    const rec: Recurring = {
      id: 'r',
      description: 'Internet',
      amountCents: 10000,
      type: 'expense',
      categoryId: 'cat-contas',
      payment: null,
      dayOfMonth: 20,
      startMonth: '2026-01',
      endMonth: null,
      active: true,
      createdAt: '',
      updatedAt: '',
      deleted: false,
    }
    // gasto 6000 em 9 dias (variável) → média 666,67/dia × 22 dias restantes + 10000 de fixo
    expect(projectMonthExpense(list, [rec], '2026-12', '2026-12-09')).toBe(Math.round(6000 + (6000 / 9) * 22 + 10000))
    // Mês passado: a projeção é o total
    expect(projectMonthExpense(list, [rec], '2026-11', '2026-12-09')).toBe(4000)
  })

  it('top gastos', () => {
    expect(topExpenses(list, 2).map((t) => t.amountCents)).toEqual([4000, 3000])
  })

  it('status do orçamento: amarelo em 80%, vermelho ao estourar', () => {
    expect(budgetStatus(7900, 10000).level).toBe('ok')
    expect(budgetStatus(8000, 10000).level).toBe('warn')
    expect(budgetStatus(10000, 10000).level).toBe('warn')
    expect(budgetStatus(10001, 10000).level).toBe('over')
    expect(budgetStatus(10001, 10000).remaining).toBe(-1)
  })

  it('agrupa por dia, mais recente primeiro', () => {
    const groups = groupByDay(list.filter((t) => !t.deleted))
    expect(groups.map((g) => g.date)).toEqual(['2026-12-08', '2026-12-02', '2026-12-01', '2026-11-03'])
    expect(groups[1]).toMatchObject({ expense: 3000, income: 500000 })
  })
})

describe('resumo por categoria', () => {
  it('mês anterior no mesmo período quando é o mês atual', () => {
    const list = [
      tx('2026-11-05', 1000, { categoryId: 'a' }),
      tx('2026-11-20', 9000, { categoryId: 'a' }),
      tx('2026-11-07', 500, { categoryId: 'b' }),
      tx('2026-11-08', 700, { categoryId: 'b', type: 'income' }),
      tx('2026-12-03', 400, { categoryId: 'a' }),
    ]
    const cur = previousCategoryTotals(list, '2026-12', '2026-12-09')
    expect(cur.get('a')).toBe(1000)
    expect(cur.get('b')).toBe(500)
    const closed = previousCategoryTotals(list, '2026-12', '2027-01-15')
    expect(closed.get('a')).toBe(10000)
  })

  it('agrupa o excedente em Demais', () => {
    const slices = expensesByCategory(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((c, i) => tx('2026-12-01', (10 - i) * 100, { categoryId: c })))
    const grouped = topSlicesWithRest(slices, 5)
    expect(grouped).toHaveLength(6)
    expect(grouped[5].categoryId).toBe(REST_ID)
    expect(grouped[5].cents).toBe(500 + 400 + 300)
    expect(grouped.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1)
    // Com só uma fatia sobrando, não vale criar "Demais".
    expect(topSlicesWithRest(slices.slice(0, 6), 5)).toHaveLength(6)
    expect(topSlicesWithRest(slices.slice(0, 6), 5).some((s) => s.categoryId === REST_ID)).toBe(false)
  })
})

describe('sugestão de orçamento', () => {
  it('média dos 3 meses anteriores, ignorando o mês atual', () => {
    const list = [
      tx('2026-09-10', 3000, { categoryId: 'a' }),
      tx('2026-10-10', 6000, { categoryId: 'a' }),
      tx('2026-11-10', 9000, { categoryId: 'a' }),
      tx('2026-12-01', 99999, { categoryId: 'a' }),
      tx('2026-08-10', 99999, { categoryId: 'a' }),
    ]
    expect(averageExpenseByCategory(list, '2026-12').get('a')).toBe(6000)
  })

  it('arredonda para valores redondos', () => {
    expect(roundBudget(0)).toBe(0)
    expect(roundBudget(12345)).toBe(13000)
    expect(roundBudget(43210)).toBe(45000)
    expect(roundBudget(123456)).toBe(130000)
  })
})
