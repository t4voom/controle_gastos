import Dexie, { type Table } from 'dexie'
import type { Budget, Category, Recurring, Setting, TableName, TableRecordMap, Transaction } from '@/domain/types'

/**
 * Fila de sincronização. Guarda só a REFERÊNCIA (tabela + id): no envio o
 * motor lê o estado atual do registro. Várias edições do mesmo registro
 * viram um único envio.
 */
export interface OutboxEntry {
  key: string
  table: TableName
  id: string
  /** Carimbo crescente; usado para não apagar da fila algo editado durante o envio. */
  queuedAt: number
}

export interface MetaEntry {
  key: string
  value: unknown
}

export class AppDB extends Dexie {
  transactions!: Table<Transaction, string>
  categories!: Table<Category, string>
  budgets!: Table<Budget, string>
  recurring!: Table<Recurring, string>
  settings!: Table<Setting, string>
  outbox!: Table<OutboxEntry, string>
  meta!: Table<MetaEntry, string>

  constructor(name = 'controle-gastos') {
    super(name)
    this.version(1).stores({
      transactions: 'id, date, categoryId, groupId, recurringId, updatedAt',
      categories: 'id, order',
      budgets: 'id, categoryId',
      recurring: 'id',
      settings: 'id',
      outbox: 'key, table, queuedAt',
      meta: 'key',
    })
  }

  tableOf<T extends TableName>(name: T): Table<TableRecordMap[T], string> {
    return this.table(name) as Table<TableRecordMap[T], string>
  }
}

export const db = new AppDB()

export const outboxKey = (table: TableName, id: string) => `${table}:${id}`

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value })
}
