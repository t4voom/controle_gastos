import { describe, expect, it } from 'vitest'
import { dueRecurringTransactions, nextOccurrence, occurrenceDate, recurringMonthlyTotals, recurringTxId } from './recurring'
import type { Recurring } from './types'

const base: Recurring = {
  id: 'r1',
  description: 'Aluguel',
  amountCents: 150000,
  type: 'expense',
  categoryId: 'cat-casa',
  payment: 'pix',
  dayOfMonth: 5,
  startMonth: '2026-10',
  endMonth: null,
  active: true,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  deleted: false,
}

describe('fixos', () => {
  it('gera todos os meses vencidos até hoje', () => {
    const txs = dueRecurringTransactions(base, '2026-12-09', new Set())
    expect(txs.map((t) => t.date)).toEqual(['2026-10-05', '2026-11-05', '2026-12-05'])
    expect(txs.map((t) => t.id)).toEqual(['rec-r1-2026-10', 'rec-r1-2026-11', 'rec-r1-2026-12'])
    expect(txs[0]).toMatchObject({ amountCents: 150000, recurringId: 'r1', categoryId: 'cat-casa', payment: 'pix', deleted: false })
  })

  it('não gera o mês atual antes do dia', () => {
    const txs = dueRecurringTransactions({ ...base, dayOfMonth: 20 }, '2026-12-09', new Set())
    expect(txs.map((t) => t.date)).toEqual(['2026-10-20', '2026-11-20'])
  })

  it('não duplica: pula ids existentes (inclusive excluídos)', () => {
    const existing = new Set([recurringTxId('r1', '2026-10'), recurringTxId('r1', '2026-11')])
    expect(dueRecurringTransactions(base, '2026-12-09', existing).map((t) => t.id)).toEqual(['rec-r1-2026-12'])
  })

  it('respeita fim, inativo e excluído', () => {
    expect(dueRecurringTransactions({ ...base, endMonth: '2026-10' }, '2026-12-09', new Set())).toHaveLength(1)
    expect(dueRecurringTransactions({ ...base, active: false }, '2026-12-09', new Set())).toHaveLength(0)
    expect(dueRecurringTransactions({ ...base, deleted: true }, '2026-12-09', new Set())).toHaveLength(0)
  })

  it('dia 31 em meses curtos usa o último dia', () => {
    expect(occurrenceDate({ dayOfMonth: 31 }, '2026-02')).toBe('2026-02-28')
    expect(occurrenceDate({ dayOfMonth: 31 }, '2026-04')).toBe('2026-04-30')
  })

  it('carimbo antigo: edição da pessoa sempre vence', () => {
    const [t] = dueRecurringTransactions(base, '2026-12-09', new Set())
    expect(t.updatedAt).toBe('2026-10-05T00:00:00.000Z')
  })

  it('próxima ocorrência', () => {
    expect(nextOccurrence(base, '2026-12-09')).toBe('2027-01-05')
    expect(nextOccurrence(base, '2026-12-05')).toBe('2026-12-05')
    expect(nextOccurrence({ ...base, startMonth: '2027-03' }, '2026-12-09')).toBe('2027-03-05')
    expect(nextOccurrence({ ...base, endMonth: '2026-12' }, '2026-12-09')).toBeNull()
  })

  it('totais mensais', () => {
    const list = [base, { ...base, id: 'r2', type: 'income' as const, amountCents: 500000 }, { ...base, id: 'r3', active: false }]
    expect(recurringMonthlyTotals(list)).toEqual({ expense: 150000, income: 500000 })
  })
})
