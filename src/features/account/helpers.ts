import { SyncError } from '@/sync/errors'

export const MIN_PASSWORD = 8
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Mensagem amigável para qualquer erro das chamadas de conta. */
export function errorMessage(err: unknown): string {
  if (err instanceof SyncError) return err.message
  return 'Algo deu errado. Tente de novo.'
}
