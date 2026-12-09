import { addMonths } from '@/lib/dates'
import type { ParsedEntry } from './parser/parseEntry'
import type { Transaction } from './types'

/** Lançamento ainda sem os campos de sincronização. */
export type TransactionDraft = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt' | 'deleted'> & { id?: string }

/**
 * Divide um total em N parcelas de centavos inteiros. As primeiras parcelas
 * absorvem o resto: 20000 / 3 → [6667, 6667, 6666].
 */
export function splitAmount(totalCents: number, parts: number): number[] {
  const n = Math.max(1, Math.floor(parts))
  const base = Math.floor(totalCents / n)
  const remainder = totalCents - base * n
  return Array.from({ length: n }, (_, i) => base + (i < remainder ? 1 : 0))
}

export interface DraftOptions {
  /** Categoria escolhida manualmente na prévia (sobrepõe o parser). */
  categoryId?: string
  newId: () => string
}

/**
 * Converte o resultado do parser em lançamentos. Compras parceladas viram N
 * lançamentos, um por mês, no mesmo dia (ou no último dia do mês).
 */
export function entryToDrafts(entry: ParsedEntry, opts: DraftOptions): TransactionDraft[] {
  if (!entry.valid || entry.amountCents === null) return []
  const categoryId = opts.categoryId ?? entry.category.id
  const description = entry.description || entry.category.name
  const base = {
    description,
    type: entry.type,
    categoryId,
    payment: entry.payment,
    recurringId: null,
    note: '',
  }
  if (entry.installments <= 1) {
    return [
      {
        ...base,
        id: opts.newId(),
        date: entry.date,
        amountCents: entry.amountCents,
        installmentIndex: null,
        installmentTotal: null,
        groupId: null,
      },
    ]
  }
  const groupId = opts.newId()
  const day = Number(entry.date.slice(8, 10))
  return splitAmount(entry.amountCents, entry.installments).map((amountCents, i) => ({
    ...base,
    id: opts.newId(),
    date: addMonths(entry.date, i, day),
    amountCents,
    installmentIndex: i + 1,
    installmentTotal: entry.installments,
    groupId,
  }))
}
