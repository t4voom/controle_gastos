/**
 * Tipos de domínio. Estes mesmos formatos trafegam em JSON entre o app e o
 * Google Apps Script (veja apps-script/Code.gs), então mudanças aqui devem
 * ser refletidas lá.
 */

/** Campos presentes em todo registro sincronizável. */
export interface SyncFields {
  /** UUID gerado no app (ou id determinístico para padrões/fixos). */
  id: string
  /** ISO 8601 (UTC). */
  createdAt: string
  /** ISO 8601 (UTC). Em conflitos vence o mais recente. */
  updatedAt: string
  /** Soft delete: linhas nunca são apagadas de verdade. */
  deleted: boolean
}

export type TxType = 'expense' | 'income'

export type PaymentMethod = 'pix' | 'credito' | 'debito' | 'dinheiro' | 'boleto' | 'outro'

/** Data local no formato YYYY-MM-DD (sem fuso). */
export type ISODate = string
/** Mês no formato YYYY-MM. */
export type MonthKey = string

export interface Transaction extends SyncFields {
  date: ISODate
  description: string
  /** Valor sempre positivo, em centavos. O sinal vem de `type`. */
  amountCents: number
  type: TxType
  categoryId: string
  payment: PaymentMethod | null
  /** Parcelamento: 1..installmentTotal (null quando à vista). */
  installmentIndex: number | null
  installmentTotal: number | null
  /** Agrupa as parcelas de uma mesma compra. */
  groupId: string | null
  /** Preenchido quando o lançamento foi gerado por um Fixo. */
  recurringId: string | null
  note: string
  /**
   * Quem lançou (id da conta na planilha compartilhada). Vazio em dados só
   * locais; a planilha preenche com quem enviou.
   */
  authorId?: string
}

export type CategoryKind = 'expense' | 'income'

export interface Category extends SyncFields {
  name: string
  emoji: string
  /** Cor em hex (#rrggbb). */
  color: string
  kind: CategoryKind
  /** Palavras-chave usadas pela entrada rápida (o app aprende novas). */
  keywords: string[]
  order: number
}

export interface Budget extends SyncFields {
  categoryId: string
  /** Limite mensal em centavos. */
  amountCents: number
}

export interface Recurring extends SyncFields {
  description: string
  amountCents: number
  type: TxType
  categoryId: string
  payment: PaymentMethod | null
  /** Dia do mês (1–31). Em meses mais curtos, usa o último dia. */
  dayOfMonth: number
  /** Primeiro mês em que é lançado (YYYY-MM). */
  startMonth: MonthKey
  /** Último mês (inclusivo) ou null para sem fim. */
  endMonth: MonthKey | null
  active: boolean
}

/** Preferência sincronizada (chave/valor). O id é a própria chave. */
export interface Setting extends SyncFields {
  value: string
}

export type TableName = 'transactions' | 'categories' | 'budgets' | 'recurring' | 'settings'

export interface TableRecordMap {
  transactions: Transaction
  categories: Category
  budgets: Budget
  recurring: Recurring
  settings: Setting
}

export type AnyRecord = TableRecordMap[TableName]

export const TABLES: TableName[] = ['categories', 'transactions', 'budgets', 'recurring', 'settings']

export const PAYMENT_METHODS: PaymentMethod[] = ['pix', 'credito', 'debito', 'dinheiro', 'boleto', 'outro']

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  credito: 'Crédito',
  debito: 'Débito',
  dinheiro: 'Dinheiro',
  boleto: 'Boleto',
  outro: 'Outro',
}

export const TYPE_LABELS: Record<TxType, string> = {
  expense: 'Gasto',
  income: 'Entrada',
}
