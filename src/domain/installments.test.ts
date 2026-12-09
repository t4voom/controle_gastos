import { describe, expect, it } from 'vitest'
import { defaultCategories } from './categories'
import { entryToDrafts, splitAmount } from './installments'
import { parseEntry } from './parser/parseEntry'

const NOW = new Date(2026, 0, 31, 10)
const categories = defaultCategories()
let n = 0
const newId = () => `id-${++n}`

describe('splitAmount', () => {
  it('distribui o resto nas primeiras parcelas', () => {
    expect(splitAmount(20000, 3)).toEqual([6667, 6667, 6666])
    expect(splitAmount(10000, 4)).toEqual([2500, 2500, 2500, 2500])
    expect(splitAmount(1, 3)).toEqual([1, 0, 0])
    expect(splitAmount(500, 1)).toEqual([500])
  })
  it('a soma sempre bate com o total', () => {
    for (const [total, parts] of [[99999, 7], [12345, 12], [100, 48]]) {
      expect(splitAmount(total, parts).reduce((a, b) => a + b, 0)).toBe(total)
    }
  })
})

describe('entryToDrafts', () => {
  it('"200 tênis 3x" cria 3 parcelas mensais no mesmo grupo', () => {
    const entry = parseEntry('200 tênis 3x', { categories, now: NOW })
    const drafts = entryToDrafts(entry, { newId })
    expect(drafts).toHaveLength(3)
    expect(drafts.map((d) => d.amountCents)).toEqual([6667, 6667, 6666])
    // 31/01 → 28/02 → 31/03 (dia original preservado quando possível)
    expect(drafts.map((d) => d.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31'])
    expect(drafts.map((d) => `${d.installmentIndex}/${d.installmentTotal}`)).toEqual(['1/3', '2/3', '3/3'])
    expect(new Set(drafts.map((d) => d.groupId)).size).toBe(1)
    expect(drafts[0].groupId).not.toBeNull()
    expect(new Set(drafts.map((d) => d.id)).size).toBe(3)
    expect(drafts.every((d) => d.description === 'Tênis' && d.categoryId === 'cat-compras')).toBe(true)
  })

  it('à vista cria um lançamento sem grupo', () => {
    const entry = parseEntry('25 gasolina pix', { categories, now: NOW })
    const [d, ...rest] = entryToDrafts(entry, { newId })
    expect(rest).toHaveLength(0)
    expect(d).toMatchObject({ amountCents: 2500, payment: 'pix', groupId: null, installmentIndex: null, type: 'expense' })
  })

  it('categoria escolhida na prévia sobrepõe a do parser', () => {
    const entry = parseEntry('15 açaí', { categories, now: NOW })
    const [d] = entryToDrafts(entry, { newId, categoryId: 'cat-alimentacao' })
    expect(d.categoryId).toBe('cat-alimentacao')
  })

  it('sem descrição usa o nome da categoria', () => {
    const [d] = entryToDrafts(parseEntry('25', { categories, now: NOW }), { newId })
    expect(d.description).toBe('Outros')
  })

  it('entrada inválida não gera nada', () => {
    expect(entryToDrafts(parseEntry('gasolina', { categories, now: NOW }), { newId })).toEqual([])
  })
})
