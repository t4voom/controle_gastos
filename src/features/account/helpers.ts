import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import { SyncError } from '@/sync/api'

export const MIN_PASSWORD = 8
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Mensagem amigável para qualquer erro das chamadas de conta. */
export function errorMessage(err: unknown): string {
  if (err instanceof SyncError) return err.message
  return 'Algo deu errado. Tente de novo.'
}

/** Quantos lançamentos existem neste aparelho. */
export function useLocalTransactionCount(): number {
  return useLiveQuery(() => db.transactions.filter((t) => !t.deleted).count(), [], 0)
}
