/**
 * Saldo em conta: um ponto de partida (quanto havia na conta num dia) mais
 * tudo o que entrou e saiu depois dele.
 *
 * O ponto de partida fica nas preferências sincronizadas (tabela settings,
 * chave `saldoInicial`). Cada conta tem os próprios dados, então é um só.
 */
import type { ISODate, Transaction } from './types'

export interface StartBalance {
  /** Em centavos. Pode ser negativo (cheque especial). */
  amountCents: number
  /** Dia a que o valor se refere. */
  date: ISODate
  /**
   * Quando o valor foi informado (ISO 8601), se foi o saldo "de agora".
   * Lançamentos desse mesmo dia criados antes disso já estão no valor.
   * `null`: é o saldo do fim do dia `date` (o dia todo já está no valor).
   */
  setAt: string | null
}

export const START_BALANCE_KEY = 'saldoInicial'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function parseStartBalance(raw: string | null | undefined): StartBalance | null {
  if (!raw) return null
  try {
    const data = JSON.parse(raw) as Partial<Record<keyof StartBalance, unknown>> | null
    if (!data || typeof data !== 'object') return null
    const amount = Number(data.amountCents)
    if (!Number.isFinite(amount) || typeof data.date !== 'string' || !DATE_RE.test(data.date)) return null
    const setAt = typeof data.setAt === 'string' && !Number.isNaN(Date.parse(data.setAt)) ? data.setAt : null
    return { amountCents: Math.round(amount), date: data.date, setAt }
  } catch {
    return null
  }
}

export function serializeStartBalance(start: StartBalance): string {
  return JSON.stringify({ amountCents: Math.round(start.amountCents), date: start.date, setAt: start.setAt })
}

/**
 * O lançamento mexe no saldo? Só os que vieram depois do ponto de partida e
 * que já aconteceram (parcelas e fixos com data futura ainda não contam).
 */
export function countsTowardBalance(t: Transaction, start: StartBalance, today: ISODate): boolean {
  if (t.deleted || t.date > today || t.date < start.date) return false
  if (t.date > start.date) return true
  return start.setAt !== null && t.createdAt > start.setAt
}

/** Saldo de hoje: ponto de partida + entradas − gastos que contam. */
export function accountBalance(list: Transaction[], start: StartBalance, today: ISODate): number {
  let cents = start.amountCents
  for (const t of list) {
    if (!countsTowardBalance(t, start, today)) continue
    cents += t.type === 'income' ? t.amountCents : -t.amountCents
  }
  return cents
}

/**
 * Ponto de partida informado agora. Hoje: vale "a partir deste instante"
 * (o que já foi lançado hoje está no valor). Outro dia: fim daquele dia.
 */
export function makeStartBalance(amountCents: number, date: ISODate, today: ISODate, now: Date = new Date()): StartBalance {
  return { amountCents: Math.round(amountCents), date, setAt: date === today ? now.toISOString() : null }
}
