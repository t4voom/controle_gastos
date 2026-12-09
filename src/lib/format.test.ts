import { describe, expect, it } from 'vitest'
import { centsToInput, formatBRL, formatBRLCompact, formatPercent, parseLooseNumber, parseMoneyInput } from './format'

const s = (text: string) => text.replace(/ /g, ' ')

describe('formatBRL', () => {
  it('formata no padrão brasileiro', () => {
    expect(s(formatBRL(123456))).toBe('R$ 1.234,56')
    expect(s(formatBRL(2500))).toBe('R$ 25,00')
    expect(s(formatBRL(5))).toBe('R$ 0,05')
    expect(s(formatBRL(0))).toBe('R$ 0,00')
    expect(s(formatBRL(100000000))).toBe('R$ 1.000.000,00')
  })
  it('negativos, sinal e opções', () => {
    expect(s(formatBRL(-1990))).toBe('−R$ 19,90')
    expect(s(formatBRL(1990, { signed: true }))).toBe('+R$ 19,90')
    expect(s(formatBRL(300000, { hideZeroCents: true }))).toBe('R$ 3.000')
    expect(formatBRL(123456, { noSymbol: true })).toBe('1.234,56')
  })
  it('valores inválidos viram zero', () => {
    expect(s(formatBRL(Number.NaN))).toBe('R$ 0,00')
  })
})

describe('formatBRLCompact', () => {
  it('resume para eixos', () => {
    expect(s(formatBRLCompact(123456))).toBe('R$ 1,2 mil')
    expect(s(formatBRLCompact(4500))).toBe('R$ 45')
    expect(s(formatBRLCompact(250000000))).toBe('R$ 2,5 mi')
  })
})

describe('formatPercent', () => {
  it('formata com vírgula', () => {
    expect(formatPercent(0.1234)).toBe('12%')
    expect(formatPercent(0.055)).toBe('5,5%')
    expect(formatPercent(-0.2, { signed: true })).toBe('−20%')
    expect(formatPercent(0.2, { signed: true })).toBe('+20%')
    expect(formatPercent(Infinity)).toBe('—')
  })
})

describe('parseLooseNumber', () => {
  it.each([
    ['25', 25],
    ['12,50', 12.5],
    ['12.50', 12.5],
    ['12,5', 12.5],
    ['1.234', 1234],
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ['1.234.567', 1234567],
    ['0,99', 0.99],
  ])('%s → %s', (input, expected) => {
    expect(parseLooseNumber(input)).toBe(expected)
  })
  it.each(['', 'abc', '1,2,3', '12,', '1.23.4', '12,345,6'])('rejeita "%s"', (input) => {
    expect(parseLooseNumber(input)).toBeNull()
  })
})

describe('parseMoneyInput / centsToInput', () => {
  it('converte para centavos', () => {
    expect(parseMoneyInput('R$ 1.234,56')).toBe(123456)
    expect(parseMoneyInput('30')).toBe(3000)
    expect(parseMoneyInput('')).toBeNull()
    expect(parseMoneyInput('abc')).toBeNull()
  })
  it('ida e volta', () => {
    expect(parseMoneyInput(centsToInput(987654))).toBe(987654)
  })
})
