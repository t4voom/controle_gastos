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

export interface DraftInput {
  date: string
  description: string
  amountCents: number
  type: Transaction['type']
  categoryId: string
  payment: Transaction['payment']
  note?: string
  /** Número de parcelas (1 = à vista). O valor é o TOTAL. */
  installments: number
}

/**
 * Cria os lançamentos de uma compra. Parcelada vira N lançamentos, um por
 * mês, no mesmo dia (ou no último dia do mês), com o total dividido em
 * centavos exatos.
 */
export function makeDrafts(input: DraftInput, newId: () => string): TransactionDraft[] {
  const base = {
    description: input.description,
    type: input.type,
    categoryId: input.categoryId,
    payment: input.payment,
    recurringId: null,
    note: input.note ?? '',
  }
  const n = input.type === 'income' ? 1 : Math.max(1, Math.floor(input.installments))
  if (n <= 1) {
    return [{ ...base, id: newId(), date: input.date, amountCents: input.amountCents, installmentIndex: null, installmentTotal: null, groupId: null }]
  }
  const groupId = newId()
  const day = Number(input.date.slice(8, 10))
  return splitAmount(input.amountCents, n).map((amountCents, i) => ({
    ...base,
    id: newId(),
    date: addMonths(input.date, i, day),
    amountCents,
    installmentIndex: i + 1,
    installmentTotal: n,
    groupId,
  }))
}

export interface DraftOptions {
  /** Categoria escolhida manualmente na prévia (sobrepõe o parser). */
  categoryId?: string
  newId: () => string
}

/** Converte o resultado do parser em lançamentos. */
export function entryToDrafts(entry: ParsedEntry, opts: DraftOptions): TransactionDraft[] {
  if (!entry.valid || entry.amountCents === null) return []
  return makeDrafts(
    {
      date: entry.date,
      description: entry.description || entry.category.name,
      amountCents: entry.amountCents,
      type: entry.type,
      categoryId: opts.categoryId ?? entry.category.id,
      payment: entry.payment,
      installments: entry.installments,
    },
    opts.newId,
  )
}
