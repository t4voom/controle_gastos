import { describe, expect, it } from 'vitest'
import { defaultCategories } from '@/domain/categories'
import type { Category, Transaction } from '@/domain/types'
import { activeFilterCount, applyFilters, defaultFilters, filtersFromParams, filtersToParams, periodLabel, periodRange } from './filters'

const today = '2026-12-09'
const cats = new Map<string, Category>(defaultCategories().map((c) => [c.id, c]))

let n = 0
function tx(p: Partial<Transaction>): Transaction {
  n++
  return {
    id: `t${n}`,
    date: today,
    description: 'Teste',
    amountCents: 1000,
    type: 'expense',
    categoryId: 'cat-outros',
    payment: null,
    installmentIndex: null,
    installmentTotal: null,
    groupId: null,
    recurringId: null,
    note: '',
    createdAt: '2026-12-09T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
    deleted: false,
    ...p,
  }
}

const list = [
  tx({ description: 'Gasolina', amountCents: 2500, categoryId: 'cat-transporte', payment: 'pix' }),
  tx({ description: 'Almoço', amountCents: 1250, categoryId: 'cat-alimentacao', payment: 'credito', date: '2026-12-08', note: 'com o time' }),
  tx({ description: 'Salário', amountCents: 300000, type: 'income', categoryId: 'cat-salario', date: '2026-12-05' }),
  tx({ description: 'Mercado', amountCents: 123400, categoryId: 'cat-mercado', payment: 'debito', date: '2026-11-20' }),
  tx({ description: 'Excluído', deleted: true }),
  tx({ description: 'Presente', categoryId: 'cat-apagada', date: '2026-12-01' }),
]

const run = (patch: Partial<ReturnType<typeof defaultFilters>>) =>
  applyFilters(list, { ...defaultFilters(today), ...patch }, cats, today).map((t) => t.description)

describe('URL ↔ filtros', () => {
  it('padrão não polui a URL', () => {
    expect(filtersToParams(defaultFilters(today), today).toString()).toBe('')
  })

  it('ida e volta preserva tudo', () => {
    const f = { ...defaultFilters(today), q: 'uber', period: 'custom' as const, from: '2026-11-01', to: '2026-11-30', categories: ['cat-transporte', 'cat-lazer'], payments: ['pix' as const], type: 'expense' as const }
    const back = filtersFromParams(filtersToParams(f, today), today)
    expect(back).toEqual(f)
  })

  it('mês diferente do atual vai para ?mes=', () => {
    const p = filtersToParams({ ...defaultFilters(today), month: '2026-10' }, today)
    expect(p.get('mes')).toBe('2026-10')
    expect(filtersFromParams(p, today).month).toBe('2026-10')
  })

  it('ignora lixo na URL', () => {
    const f = filtersFromParams(new URLSearchParams('periodo=xyz&mes=2026-13&de=ontem&pag=pix,cheque&tipo=talvez'), today)
    expect(f.period).toBe('mes')
    expect(f.month).toBe('2026-12')
    expect(f.from).toBeNull()
    expect(f.payments).toEqual(['pix'])
    expect(f.type).toBeNull()
  })
})

describe('períodos', () => {
  it('intervalos', () => {
    expect(periodRange(defaultFilters(today), today)).toEqual({ start: '2026-12-01', end: '2026-12-31' })
    expect(periodRange({ ...defaultFilters(today), period: '30d' }, today)).toEqual({ start: '2026-11-10', end: today })
    expect(periodRange({ ...defaultFilters(today), period: 'ano' }, today)).toEqual({ start: '2026-01-01', end: '2026-12-31' })
  })

  it('personalizado invertido é corrigido', () => {
    expect(periodRange({ ...defaultFilters(today), period: 'custom', from: '2026-12-10', to: '2026-12-01' }, today)).toEqual({ start: '2026-12-01', end: '2026-12-10' })
  })

  it('rótulos', () => {
    expect(periodLabel(defaultFilters(today), today)).toBe('Este mês')
    expect(periodLabel({ ...defaultFilters(today), month: '2026-11' }, today)).toBe('Mês passado')
    expect(periodLabel({ ...defaultFilters(today), month: '2025-08' }, today)).toBe('Agosto de 2025')
    expect(periodLabel({ ...defaultFilters(today), period: 'custom', from: '2026-11-01' }, today)).toBe('Desde 01/11/2026')
  })

  it('contador de filtros ativos', () => {
    expect(activeFilterCount(defaultFilters(today), today)).toBe(0)
    expect(activeFilterCount({ ...defaultFilters(today), q: 'x' }, today)).toBe(0)
    expect(activeFilterCount({ ...defaultFilters(today), period: 'tudo', categories: ['a'], type: 'income' }, today)).toBe(3)
  })
})

describe('applyFilters', () => {
  it('mês atual e sem excluídos', () => {
    expect(run({})).toEqual(['Gasolina', 'Almoço', 'Salário', 'Presente'])
  })

  it('todo o período inclui novembro', () => {
    expect(run({ period: 'tudo' })).toContain('Mercado')
  })

  it('tipo, categoria e pagamento', () => {
    expect(run({ type: 'income' })).toEqual(['Salário'])
    expect(run({ categories: ['cat-transporte', 'cat-alimentacao'] })).toEqual(['Gasolina', 'Almoço'])
    expect(run({ payments: ['credito'] })).toEqual(['Almoço'])
  })

  it('categoria apagada conta como Outros', () => {
    expect(run({ categories: ['cat-outros'] })).toEqual(['Presente'])
  })

  it('busca sem acento, em observação, categoria e valor', () => {
    expect(run({ q: 'almoco' })).toEqual(['Almoço'])
    expect(run({ q: 'time' })).toEqual(['Almoço'])
    expect(run({ q: 'transporte' })).toEqual(['Gasolina'])
    expect(run({ q: '12,50' })).toEqual(['Almoço'])
    expect(run({ q: '12.50' })).toEqual(['Almoço'])
    expect(run({ q: '1234', period: 'tudo' })).toEqual(['Mercado'])
    expect(run({ q: 'pix gasolina' })).toEqual(['Gasolina'])
    expect(run({ q: 'pix almoço' })).toEqual([])
  })
})

describe('quem lançou', () => {
  const shared = [
    tx({ description: 'Pão', authorId: 'u-gus' }),
    tx({ description: 'Farmácia', authorId: 'u-ana' }),
    tx({ description: 'Antigo, sem autor' }),
  ]

  it('vai e volta pela URL (?quem=) e conta como filtro ativo', () => {
    const f = { ...defaultFilters(today), person: 'u-ana' }
    const params = filtersToParams(f, today)
    expect(params.get('quem')).toBe('u-ana')
    expect(filtersFromParams(params, today).person).toBe('u-ana')
    expect(filtersFromParams(new URLSearchParams(), today).person).toBeNull()
    expect(activeFilterCount(f, today)).toBe(1)
  })

  it('mostra só os lançamentos da pessoa escolhida', () => {
    const only = (person: string | null) => applyFilters(shared, { ...defaultFilters(today), person }, cats, today).map((t) => t.description)
    expect(only('u-ana')).toEqual(['Farmácia'])
    expect(only('u-gus')).toEqual(['Pão'])
    expect(only(null)).toHaveLength(3)
  })
})
