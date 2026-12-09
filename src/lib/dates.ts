/**
 * Datas "de calendário" (sem fuso horário) no formato YYYY-MM-DD.
 * Todo cálculo é feito no horário local do aparelho.
 */
import type { ISODate, MonthKey } from '@/domain/types'

export const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
export const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const MONTHS_LONG = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]
export const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const pad = (n: number) => String(n).padStart(2, '0')

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function parseISODate(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1, 12)
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now)
}

export function isValidISODate(iso: unknown): iso is ISODate {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const d = parseISODate(iso)
  return toISODate(d) === iso
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = parseISODate(iso)
  d.setDate(d.getDate() + days)
  return toISODate(d)
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(year, month1, 0).getDate()
}

/** Soma meses mantendo o dia (limitado ao último dia do mês): 31/01 + 1 → 28/02. */
export function addMonths(iso: ISODate, months: number, preferredDay?: number): ISODate {
  const [y, m, d] = iso.split('-').map(Number)
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  const day = Math.min(preferredDay ?? d, daysInMonth(ny, nm))
  return `${ny}-${pad(nm)}-${pad(day)}`
}

export function monthKey(iso: ISODate): MonthKey {
  return iso.slice(0, 7)
}

export function currentMonth(now: Date = new Date()): MonthKey {
  return monthKey(todayISO(now))
}

export function addMonthKey(month: MonthKey, delta: number): MonthKey {
  return monthKey(addMonths(`${month}-01`, delta))
}

export function monthRange(month: MonthKey): { start: ISODate; end: ISODate; days: number } {
  const [y, m] = month.split('-').map(Number)
  const days = daysInMonth(y, m)
  return { start: `${month}-01`, end: `${month}-${pad(days)}`, days }
}

export function compareMonth(a: MonthKey, b: MonthKey): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Diferença em dias (b − a). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000)
}

/** "2026-12-05" → "05/12/2026" */
export function formatDateBR(iso: ISODate): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** "2026-12-05" → "05/12" */
export function formatDayMonth(iso: ISODate): string {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

/** Rótulo curto: "Hoje", "Ontem", "Amanhã", "sex, 04/12" (ou com ano se for outro ano). */
export function relativeDayLabel(iso: ISODate, today: ISODate = todayISO()): string {
  const diff = diffDays(today, iso)
  if (diff === 0) return 'Hoje'
  if (diff === -1) return 'Ontem'
  if (diff === 1) return 'Amanhã'
  const d = parseISODate(iso)
  const base = `${WEEKDAYS_SHORT[d.getDay()]}, ${formatDayMonth(iso)}`
  return iso.slice(0, 4) === today.slice(0, 4) ? base : `${base}/${iso.slice(0, 4)}`
}

/** Cabeçalho de grupo na lista: "Hoje", "Ontem", "Segunda, 7 de dezembro". */
export function dayHeaderLabel(iso: ISODate, today: ISODate = todayISO()): string {
  const diff = diffDays(today, iso)
  if (diff === 0) return 'Hoje'
  if (diff === -1) return 'Ontem'
  const d = parseISODate(iso)
  const weekday = WEEKDAYS_LONG[d.getDay()].replace('-feira', '')
  const label = `${capitalize(weekday)}, ${d.getDate()} de ${MONTHS_LONG[d.getMonth()]}`
  return iso.slice(0, 4) === today.slice(0, 4) ? label : `${label} de ${d.getFullYear()}`
}

/** "2026-12" → "dezembro de 2026" (ou só "dezembro" se `short`). */
export function monthLabel(month: MonthKey, opts: { withYear?: boolean } = {}): string {
  const [y, m] = month.split('-').map(Number)
  const name = MONTHS_LONG[m - 1]
  return opts.withYear === false ? name : `${name} de ${y}`
}

export function capitalize(text: string): string {
  return text ? text[0].toLocaleUpperCase('pt-BR') + text.slice(1) : text
}

/** Saudação conforme o horário. */
export function greeting(now: Date = new Date()): string {
  const h = now.getHours()
  if (h < 5) return 'Boa noite'
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

/** Lista de datas ISO entre start e end (inclusive). */
export function eachDay(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

/** "agora mesmo", "há 5 min", "há 2 h", "ontem às 14:03", "04/12 às 09:15". */
export function formatTimeAgo(iso: string, now: Date = new Date()): string {
  const then = new Date(iso)
  const ms = now.getTime() - then.getTime()
  if (!Number.isFinite(ms)) return '—'
  const min = Math.floor(ms / 60_000)
  if (min < 1) return 'agora mesmo'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 12) return `há ${h} h`
  const time = `${String(then.getHours()).padStart(2, '0')}:${String(then.getMinutes()).padStart(2, '0')}`
  const diff = diffDays(toISODate(now), toISODate(then))
  if (diff === 0) return `hoje às ${time}`
  if (diff === -1) return `ontem às ${time}`
  return `${formatDayMonth(toISODate(then))} às ${time}`
}
