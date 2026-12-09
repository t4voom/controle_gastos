import { useSyncExternalStore } from 'react'
import { configChanges, loadConfig, type SheetsConfig } from './config'

let snapshot: SheetsConfig | null | undefined

const getSnapshot = () => {
  if (snapshot === undefined) snapshot = loadConfig()
  return snapshot
}

function subscribe(listener: () => void) {
  return configChanges.on(() => {
    snapshot = undefined
    listener()
  })
}

/**
 * Configuração da planilha para a interface (re-renderiza ao entrar/sair).
 * Para chamar a API, use `loadConfig()` na hora: a sessão pode ter sido renovada.
 */
export function useSheetsConfig(): SheetsConfig | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
