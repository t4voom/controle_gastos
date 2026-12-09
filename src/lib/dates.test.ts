import { describe, expect, it } from 'vitest'
import {
  formatTimeAgo,
  addDays,
  addMonthKey,
  addMonths,
  dayHeaderLabel,
  diffDays,
  eachDay,
  formatDateBR,
  greeting,
  isValidISODate,
  monthLabel,
  monthRange,
  relativeDayLabel,
} from './dates'

describe('datas', () => {
  it('soma dias atravessando meses e anos', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('soma meses limitando ao último dia', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15')
    expect(addMonths('2026-02-28', 1, 31)).toBe('2026-03-31')
    expect(addMonthKey('2026-12', 2)).toBe('2027-02')
  })
  it('valida datas', () => {
    expect(isValidISODate('2026-02-29')).toBe(false)
    expect(isValidISODate('2028-02-29')).toBe(true)
    expect(isValidISODate('2026-13-01')).toBe(false)
    expect(isValidISODate('05/12/2026')).toBe(false)
  })
  it('formato brasileiro e rótulos', () => {
    expect(formatDateBR('2026-12-05')).toBe('05/12/2026')
    expect(relativeDayLabel('2026-12-09', '2026-12-09')).toBe('Hoje')
    expect(relativeDayLabel('2026-12-08', '2026-12-09')).toBe('Ontem')
    expect(relativeDayLabel('2026-12-04', '2026-12-09')).toBe('sex, 04/12')
    expect(relativeDayLabel('2025-12-04', '2026-12-09')).toBe('qui, 04/12/2025')
    expect(dayHeaderLabel('2026-12-07', '2026-12-09')).toBe('Segunda, 7 de dezembro')
    expect(monthLabel('2026-03')).toBe('março de 2026')
    expect(monthLabel('2026-03', { withYear: false })).toBe('março')
  })
  it('intervalos', () => {
    expect(monthRange('2026-02')).toEqual({ start: '2026-02-01', end: '2026-02-28', days: 28 })
    expect(diffDays('2026-12-01', '2026-12-09')).toBe(8)
    expect(eachDay('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  })
  it('saudação', () => {
    expect(greeting(new Date(2026, 0, 1, 9))).toBe('Bom dia')
    expect(greeting(new Date(2026, 0, 1, 14))).toBe('Boa tarde')
    expect(greeting(new Date(2026, 0, 1, 21))).toBe('Boa noite')
  })
})

describe('formatTimeAgo', () => {
  const now = new Date(2026, 11, 9, 15, 30)
  it('recente', () => {
    expect(formatTimeAgo(new Date(2026, 11, 9, 15, 29, 40).toISOString(), now)).toBe('agora mesmo')
    expect(formatTimeAgo(new Date(2026, 11, 9, 15, 25).toISOString(), now)).toBe('há 5 min')
    expect(formatTimeAgo(new Date(2026, 11, 9, 13, 10).toISOString(), now)).toBe('há 2 h')
  })
  it('dias anteriores', () => {
    expect(formatTimeAgo(new Date(2026, 11, 8, 14, 3).toISOString(), now)).toBe('ontem às 14:03')
    expect(formatTimeAgo(new Date(2026, 11, 4, 9, 15).toISOString(), now)).toBe('04/12 às 09:15')
    expect(formatTimeAgo('lixo', now)).toBe('—')
  })
})
