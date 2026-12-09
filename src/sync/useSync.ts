import { useSyncExternalStore } from 'react'
import { usePendingCount } from '@/db/hooks'
import { syncStore, type SyncState } from './engine'

export function useSyncState(): SyncState {
  return useSyncExternalStore(syncStore.subscribe, syncStore.get, syncStore.get)
}

export type SyncIndicator =
  | { kind: 'local' }
  | { kind: 'signedOut'; expired: boolean; pending: number }
  | { kind: 'synced'; lastSyncAt: string | null }
  | { kind: 'pending'; pending: number }
  | { kind: 'syncing'; pending: number }
  | { kind: 'offline'; pending: number }
  | { kind: 'error'; message: string; pending: number }

/** Junta o estado do motor com o tamanho da fila num único status para a UI. */
export function useSyncIndicator(): SyncIndicator {
  const s = useSyncState()
  const pending = usePendingCount()
  switch (s.phase) {
    case 'unconfigured':
      return { kind: 'local' }
    case 'signedOut':
      return { kind: 'signedOut', expired: s.error?.code === 'UNAUTHORIZED', pending }
    case 'syncing':
      return { kind: 'syncing', pending }
    case 'offline':
      return { kind: 'offline', pending }
    case 'error':
      return { kind: 'error', message: s.error?.message ?? 'Erro ao sincronizar.', pending }
    default:
      return pending > 0 ? { kind: 'pending', pending } : { kind: 'synced', lastSyncAt: s.lastSyncAt }
  }
}
