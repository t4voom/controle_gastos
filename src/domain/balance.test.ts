import { describe, expect, it } from 'vitest'
import {
  accountBalance,
  countsTowardBalance,
  makeStartBalance,
  parseStartBalance,
  serializeStartBalance,
  type StartBalance,
} from './balance'
import type { Transaction } from './types'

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
    createdAt: `${date}T12:00:00.000Z`,
    updatedAt: `${date}T12:00:00.000Z`,
    deleted: false,
    ...extra,
  }
}

const start: StartBalance = { amountCents: 100_000, date: '2026-12-09', setAt: '2026-12-09T15:00:00.000Z' }

describe('formato', () => {
  it('ida e volta em JSON, inclusive negativo', () => {
    const negative: StartBalance = { amountCents: -2550, date: '2026-12-01', setAt: null }
    expect(parseStartBalance(serializeStartBalance(start))).toEqual(start)
    expect(parseStartBalance(serializeStartBalance(negative))).toEqual(negative)
  })

  it('ignora valores quebrados (editados à mão no painel)', () => {
    expect(parseStartBalance(null)).toBeNull()
    expect(parseStartBalance('')).toBeNull()
    expect(parseStartBalance('1500')).toBeNull()
    expect(parseStartBalance('{"amountCents":"abc","date":"2026-12-01"}')).toBeNull()
    expect(parseStartBalance('{"amountCents":100,"date":"01/12/2026"}')).toBeNull()
    expect(parseStartBalance('{"amountCents":100.4,"date":"2026-12-01","setAt":"ontem"}')).toEqual({
      amountCents: 100,
      date: '2026-12-01',
      setAt: null,
    })
  })

  it('hoje vale a partir de agora; outro dia, do fim daquele dia', () => {
    const now = new Date('2026-12-09T18:30:00.000Z')
    expect(makeStartBalance(5000, '2026-12-09', '2026-12-09', now)).toEqual({ amountCents: 5000, date: '2026-12-09', setAt: now.toISOString() })
    expect(makeStartBalance(5000, '2026-12-01', '2026-12-09', now)).toEqual({ amountCents: 5000, date: '2026-12-01', setAt: null })
  })
})

describe('saldo em conta', () => {
  const today = '2026-12-15'

  it('lançado hoje antes de informar o saldo já está no valor', () => {
    expect(countsTowardBalance(tx('2026-12-09', 500, { createdAt: '2026-12-09T14:00:00.000Z' }), start, today)).toBe(false)
    expect(countsTowardBalance(tx('2026-12-09', 500, { createdAt: '2026-12-09T16:00:00.000Z' }), start, today)).toBe(true)
  })

  it('dias anteriores, futuros e excluídos não contam', () => {
    expect(countsTowardBalance(tx('2026-12-08', 500, { createdAt: '2026-12-10T10:00:00.000Z' }), start, today)).toBe(false)
    expect(countsTowardBalance(tx('2026-12-20', 500), start, today)).toBe(false)
    expect(countsTowardBalance(tx('2026-12-10', 500, { deleted: true }), start, today)).toBe(false)
    expect(countsTowardBalance(tx('2026-12-10', 500), start, today)).toBe(true)
  })

  it('saldo do fim do dia: nada daquele dia conta, nem lançado depois', () => {
    const endOfDay: StartBalance = { ...start, setAt: null }
    expect(countsTowardBalance(tx('2026-12-09', 500, { createdAt: '2026-12-12T10:00:00.000Z' }), endOfDay, today)).toBe(false)
    expect(countsTowardBalance(tx('2026-12-10', 500), endOfDay, today)).toBe(true)
  })

  it('soma entradas e desconta gastos', () => {
    const list = [
      tx('2026-12-10', 300_000, { type: 'income' }),
      tx('2026-12-11', 4_550),
      tx('2026-12-12', 12_000, { payment: 'credito' }),
      tx('2026-12-16', 99_999), // parcela futura
      tx('2026-12-01', 50_000), // antes do ponto de partida
    ]
    expect(accountBalance(list, start, today)).toBe(100_000 + 300_000 - 4_550 - 12_000)
    expect(accountBalance(list, start, '2026-12-16')).toBe(100_000 + 300_000 - 4_550 - 12_000 - 99_999)
  })

  it('pode ficar negativo', () => {
    expect(accountBalance([tx('2026-12-10', 150_000)], start, today)).toBe(-50_000)
    expect(accountBalance([], { ...start, amountCents: -1000 }, today)).toBe(-1000)
  })
})
