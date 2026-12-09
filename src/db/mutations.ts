/**
 * Toda gravação do app passa por aqui. Cada função:
 *   1. grava no IndexedDB (a interface atualiza na hora via useLiveQuery);
 *   2. coloca o registro na fila de sincronização, na MESMA transação;
 *   3. avisa o motor de sync (localChanges).
 */
import { serializeStartBalance, START_BALANCE_KEY, startBalanceKey, type StartBalance } from '@/domain/balance'
import { defaultCategories, learnCategory, OUTROS_ID } from '@/domain/categories'
import type { TransactionDraft } from '@/domain/installments'
import { dueRecurringTransactions } from '@/domain/recurring'
import type { Budget, Category, Recurring, Setting, TableName, TableRecordMap, Transaction } from '@/domain/types'
import { localChanges } from '@/lib/events'
import { monotonicMs, nowISO, uuid } from '@/lib/id'
import { currentUserId } from '@/sync/config'
import { db, outboxKey } from './schema'

type RecordOf<T extends TableName> = TableRecordMap[T]

/** Grava registros + fila de sync atomicamente. */
export async function putAndQueue<T extends TableName>(table: T, records: RecordOf<T>[]): Promise<void> {
  if (records.length === 0) return
  await db.transaction('rw', db.table(table), db.outbox, async () => {
    await db.tableOf(table).bulkPut(records)
    await db.outbox.bulkPut(records.map((r) => ({ key: outboxKey(table, r.id), table, id: r.id, queuedAt: monotonicMs() })))
  })
  localChanges.emit()
}

function stampNew<T extends object>(data: T & { id?: string }): T & { id: string; createdAt: string; updatedAt: string; deleted: boolean } {
  const now = nowISO()
  return { ...data, id: data.id ?? uuid(), createdAt: now, updatedAt: now, deleted: false }
}

async function patchRecords<T extends TableName>(
  table: T,
  ids: string[],
  patch: (r: RecordOf<T>) => Partial<RecordOf<T>>,
): Promise<RecordOf<T>[]> {
  const current = (await db.tableOf(table).bulkGet(ids)).filter((r): r is RecordOf<T> => Boolean(r))
  const updated = current.map((r) => ({ ...r, ...patch(r), updatedAt: nowISO() }) as RecordOf<T>)
  await putAndQueue(table, updated)
  return updated
}

/* ── Lançamentos ─────────────────────────────────────────── */

export async function createTransactions(drafts: TransactionDraft[]): Promise<Transaction[]> {
  const author = currentUserId()
  const records = drafts.map((d) => stampNew<TransactionDraft>(author && !d.authorId ? { ...d, authorId: author } : d) as Transaction)
  await putAndQueue('transactions', records)
  return records
}

export interface UpdateOptions {
  /** Aprender a nova categoria a partir da descrição (padrão: true). */
  learn?: boolean
}

export async function updateTransaction(
  id: string,
  patch: Partial<Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>>,
  opts: UpdateOptions = {},
): Promise<Transaction | undefined> {
  const before = await db.transactions.get(id)
  if (!before) return undefined
  const [after] = await patchRecords('transactions', [id], () => patch)
  if (opts.learn !== false && patch.categoryId && patch.categoryId !== before.categoryId) {
    await learnFromCategoryChange(after.description, patch.categoryId)
  }
  return after
}

export async function deleteTransactions(ids: string[]): Promise<void> {
  await patchRecords('transactions', ids, () => ({ deleted: true }))
}

export async function restoreTransactions(ids: string[]): Promise<void> {
  await patchRecords('transactions', ids, () => ({ deleted: false }))
}

/** Ids de todas as parcelas da mesma compra (ou só o próprio id). */
export async function installmentGroupIds(tx: Transaction): Promise<string[]> {
  if (!tx.groupId) return [tx.id]
  const group = await db.transactions.where('groupId').equals(tx.groupId).toArray()
  return group.filter((t) => !t.deleted).map((t) => t.id)
}

/* ── Categorias ─────────────────────────────────────────── */

export type CategoryDraft = Omit<Category, 'id' | 'createdAt' | 'updatedAt' | 'deleted' | 'order'> & { id?: string; order?: number }

export async function saveCategory(draft: CategoryDraft): Promise<Category> {
  const existing = draft.id ? await db.categories.get(draft.id) : undefined
  const cleanKeywords = dedupeKeywords(draft.keywords)
  let record: Category
  if (existing) {
    record = { ...existing, ...draft, keywords: cleanKeywords, id: existing.id, order: draft.order ?? existing.order, updatedAt: nowISO() }
  } else {
    const max = await db.categories.orderBy('order').last()
    record = stampNew({ ...draft, keywords: cleanKeywords, order: draft.order ?? (max ? max.order + 1 : 0) }) as Category
  }
  await putAndQueue('categories', [record])
  return record
}

export async function deleteCategory(id: string): Promise<void> {
  if (id === OUTROS_ID) throw new Error('A categoria "Outros" não pode ser excluída.')
  await patchRecords('categories', [id], () => ({ deleted: true }))
}

/** Aplica o aprendizado de categoria (palavra-chave sai de uma e vai para outra). */
export async function learnFromCategoryChange(description: string, categoryId: string): Promise<Category[]> {
  const categories = await db.categories.toArray()
  const changed = learnCategory(categories, description, categoryId).map((c) => ({ ...c, updatedAt: nowISO() }))
  await putAndQueue('categories', changed)
  return changed
}

function dedupeKeywords(list: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const k = raw.trim().toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ')
    const key = k.normalize('NFD').replace(/[̀-ͯ]/g, '')
    if (!k || seen.has(key)) continue
    seen.add(key)
    out.push(k)
  }
  return out
}

/** Cria as categorias padrão se o banco estiver vazio (primeiro uso). */
export async function ensureDefaultCategories(): Promise<void> {
  const count = await db.categories.count()
  if (count > 0) return
  // Padrões entram na fila: assim a planilha recebe as categorias. Como o
  // carimbo é antigo (2000-01-01), qualquer versão da planilha vence.
  await putAndQueue('categories', defaultCategories())
}

/* ── Orçamentos ─────────────────────────────────────────── */

/** Um orçamento por categoria (id determinístico: dois aparelhos não duplicam). */
export const budgetId = (categoryId: string) => `budget-${categoryId}`

export async function setBudget(categoryId: string, amountCents: number | null): Promise<void> {
  const id = budgetId(categoryId)
  const existing = await db.budgets.get(id)
  if (amountCents === null || amountCents <= 0) {
    if (existing && !existing.deleted) await patchRecords('budgets', [id], () => ({ deleted: true }))
    return
  }
  const record: Budget = existing
    ? { ...existing, amountCents, deleted: false, updatedAt: nowISO() }
    : (stampNew({ id, categoryId, amountCents }) as Budget)
  await putAndQueue('budgets', [record])
}

/* ── Fixos ──────────────────────────────────────────────── */

export type RecurringDraft = Omit<Recurring, 'id' | 'createdAt' | 'updatedAt' | 'deleted'> & { id?: string }

export async function saveRecurring(draft: RecurringDraft): Promise<Recurring> {
  const existing = draft.id ? await db.recurring.get(draft.id) : undefined
  const record: Recurring = existing
    ? { ...existing, ...draft, id: existing.id, updatedAt: nowISO() }
    : (stampNew(draft) as Recurring)
  await putAndQueue('recurring', [record])
  return record
}

export async function deleteRecurring(id: string): Promise<void> {
  await patchRecords('recurring', [id], () => ({ deleted: true, active: false }))
}

/**
 * Lança os fixos que já venceram e ainda não existem. Seguro para rodar
 * várias vezes e em vários aparelhos (ids determinísticos).
 */
export async function generateDueRecurring(today: string): Promise<Transaction[]> {
  const items = await db.recurring.toArray()
  if (items.length === 0) return []
  const ids = new Set(await db.transactions.where('recurringId').anyOf(items.map((r) => r.id)).primaryKeys())
  const due = items.flatMap((r) => dueRecurringTransactions(r, today, ids))
  await putAndQueue('transactions', due)
  return due
}

/* ── Preferências sincronizadas ─────────────────────────── */

export async function setSetting(key: string, value: string): Promise<void> {
  const existing = await db.settings.get(key)
  const record: Setting = existing
    ? { ...existing, value, deleted: false, updatedAt: nowISO() }
    : (stampNew({ id: key, value }) as Setting)
  await putAndQueue('settings', [record])
}

/** Remove uma preferência (soft delete, para a exclusão chegar à planilha). */
export async function deleteSetting(key: string): Promise<void> {
  const existing = await db.settings.get(key)
  if (!existing || existing.deleted) return
  await putAndQueue('settings', [{ ...existing, deleted: true, updatedAt: nowISO() }])
}

/* ── Saldo em conta ─────────────────────────────────────── */

/** Guarda o ponto de partida do saldo de quem usa o aparelho. */
export async function saveStartBalance(start: StartBalance): Promise<void> {
  await setSetting(startBalanceKey(currentUserId()), serializeStartBalance(start))
}

export async function deleteStartBalance(): Promise<void> {
  await deleteSetting(startBalanceKey(currentUserId()))
}

/**
 * Ao entrar numa conta, o saldo informado antes (do aparelho) passa a ser
 * de quem entrou. Ele ainda não foi para planilha nenhuma: a chave antiga
 * some daqui sem deixar rastro.
 */
export async function adoptStartBalance(userId: string): Promise<boolean> {
  if (!userId) return false
  const local = await db.settings.get(START_BALANCE_KEY)
  if (!local) return false
  const key = startBalanceKey(userId)
  await db.transaction('rw', [db.settings, db.outbox], async () => {
    const target = await db.settings.get(key)
    if (!local.deleted && (!target || target.deleted)) {
      const now = nowISO()
      await db.settings.put({ ...local, id: key, createdAt: target?.createdAt ?? now, updatedAt: now })
      await db.outbox.put({ key: outboxKey('settings', key), table: 'settings', id: key, queuedAt: monotonicMs() })
    }
    await db.settings.delete(START_BALANCE_KEY)
    await db.outbox.delete(outboxKey('settings', START_BALANCE_KEY))
  })
  localChanges.emit()
  return true
}

/* ── Manutenção ─────────────────────────────────────────── */

/** Apaga TODOS os dados locais (a planilha não é afetada). */
export async function wipeLocalData(): Promise<void> {
  await db.transaction('rw', [db.transactions, db.categories, db.budgets, db.recurring, db.settings, db.outbox, db.meta], async () => {
    await Promise.all([
      db.transactions.clear(),
      db.categories.clear(),
      db.budgets.clear(),
      db.recurring.clear(),
      db.settings.clear(),
      db.outbox.clear(),
      db.meta.clear(),
    ])
  })
  await ensureDefaultCategories()
}

/**
 * Lançamentos feitos antes de entrar numa conta passam a ser de quem entrou
 * (sem mudar `updatedAt`: é só o carimbo de autoria).
 */
export async function claimUnownedTransactions(userId: string): Promise<number> {
  if (!userId) return 0
  return db.transactions.filter((t) => !t.authorId).modify({ authorId: userId })
}

/** Coloca TODOS os registros locais na fila (útil para repovoar uma planilha nova). */
export async function queueEverything(): Promise<number> {
  let total = 0
  const tables: TableName[] = ['categories', 'transactions', 'budgets', 'recurring', 'settings']
  await db.transaction('rw', [...tables.map((t) => db.table(t)), db.outbox], async () => {
    for (const table of tables) {
      const ids = (await db.table(table).toCollection().primaryKeys()) as string[]
      await db.outbox.bulkPut(ids.map((id) => ({ key: outboxKey(table, id), table, id, queuedAt: monotonicMs() })))
      total += ids.length
    }
  })
  localChanges.emit()
  return total
}
