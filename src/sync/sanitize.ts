/**
 * Validação defensiva do que chega da planilha. A pessoa pode editar o
 * Sheets à mão, então nada é confiável: tudo é convertido para o formato
 * esperado ou descartado.
 */
import { OUTROS_ID } from '@/domain/categories'
import {
  PAYMENT_METHODS,
  type Budget,
  type Category,
  type PaymentMethod,
  type Recurring,
  type Setting,
  type TableName,
  type TableRecordMap,
  type Transaction,
} from '@/domain/types'
import { isValidISODate } from '@/lib/dates'

type Raw = Record<string, unknown>

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : v === null || v === undefined ? fallback : String(v))
const int = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.round(n) : fallback
}
const bool = (v: unknown): boolean => v === true || v === 'true' || v === 'TRUE'
const iso = (v: unknown): string | null => {
  const s = str(v)
  return s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : null
}
const nullableStr = (v: unknown): string | null => {
  const s = str(v).trim()
  return s ? s : null
}
const payment = (v: unknown): PaymentMethod | null =>
  PAYMENT_METHODS.includes(v as PaymentMethod) ? (v as PaymentMethod) : null
const month = (v: unknown): string | null => {
  const s = str(v)
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : null
}

function base(raw: Raw): { id: string; createdAt: string; updatedAt: string; deleted: boolean } | null {
  const id = str(raw.id).trim()
  const updatedAt = iso(raw.updatedAt)
  if (!id || !updatedAt) return null
  return { id, createdAt: iso(raw.createdAt) ?? updatedAt, updatedAt, deleted: bool(raw.deleted) }
}

function transaction(raw: Raw): Transaction | null {
  const b = base(raw)
  if (!b || !isValidISODate(raw.date)) return null
  const index = raw.installmentIndex === null || raw.installmentIndex === undefined ? null : int(raw.installmentIndex)
  const total = raw.installmentTotal === null || raw.installmentTotal === undefined ? null : int(raw.installmentTotal)
  const validInstallment = index !== null && total !== null && index >= 1 && index <= total
  return {
    ...b,
    date: raw.date as string,
    description: str(raw.description).trim(),
    amountCents: Math.abs(int(raw.amountCents)),
    type: raw.type === 'income' ? 'income' : 'expense',
    categoryId: str(raw.categoryId).trim() || OUTROS_ID,
    payment: payment(raw.payment),
    installmentIndex: validInstallment ? index : null,
    installmentTotal: validInstallment ? total : null,
    groupId: nullableStr(raw.groupId),
    recurringId: nullableStr(raw.recurringId),
    note: str(raw.note),
    authorId: str(raw.authorId).trim(),
  }
}

function category(raw: Raw): Category | null {
  const b = base(raw)
  if (!b) return null
  const name = str(raw.name).trim()
  if (!name && !b.deleted) return null
  return {
    ...b,
    name: name || 'Sem nome',
    emoji: str(raw.emoji).trim() || '📦',
    color: /^#[0-9a-f]{6}$/i.test(str(raw.color)) ? str(raw.color) : '#71717a',
    kind: raw.kind === 'income' ? 'income' : 'expense',
    keywords: Array.isArray(raw.keywords) ? raw.keywords.map((k) => str(k).trim()).filter(Boolean) : [],
    order: int(raw.order, 999),
  }
}

function budget(raw: Raw): Budget | null {
  const b = base(raw)
  const categoryId = str(raw.categoryId).trim()
  if (!b || !categoryId) return null
  return { ...b, categoryId, amountCents: Math.abs(int(raw.amountCents)) }
}

function recurring(raw: Raw): Recurring | null {
  const b = base(raw)
  const startMonth = month(raw.startMonth)
  if (!b || !startMonth) return null
  return {
    ...b,
    description: str(raw.description).trim() || 'Fixo',
    amountCents: Math.abs(int(raw.amountCents)),
    type: raw.type === 'income' ? 'income' : 'expense',
    categoryId: str(raw.categoryId).trim() || OUTROS_ID,
    payment: payment(raw.payment),
    dayOfMonth: Math.min(31, Math.max(1, int(raw.dayOfMonth, 1))),
    startMonth,
    endMonth: month(raw.endMonth),
    active: raw.active === undefined ? true : bool(raw.active),
  }
}

function setting(raw: Raw): Setting | null {
  const b = base(raw)
  if (!b) return null
  return { ...b, value: str(raw.value) }
}

const SANITIZERS: { [T in TableName]: (raw: Raw) => TableRecordMap[T] | null } = {
  transactions: transaction,
  categories: category,
  budgets: budget,
  recurring,
  settings: setting,
}

export function sanitizeRecords<T extends TableName>(table: T, list: unknown): TableRecordMap[T][] {
  if (!Array.isArray(list)) return []
  const out: TableRecordMap[T][] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const rec = SANITIZERS[table](item as Raw)
    if (rec) out.push(rec as TableRecordMap[T])
  }
  return out
}
