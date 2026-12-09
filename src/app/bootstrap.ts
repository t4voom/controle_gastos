import { ensureDefaultCategories, generateDueRecurring } from '@/db/mutations'
import { todayISO } from '@/lib/dates'
import { startAutoSync } from '@/sync/engine'

let started: Promise<void> | null = null

/**
 * Inicialização: categorias padrão, fixos vencidos e sincronização
 * automática. Também pede ao navegador para não apagar o IndexedDB.
 */
export function bootstrap(): Promise<void> {
  if (started) return started
  started = (async () => {
    try {
      await navigator.storage?.persist?.()
    } catch {
      /* navegador sem suporte */
    }
    await ensureDefaultCategories()
    await generateDueRecurring(todayISO())
    startAutoSync()
  })()
  return started
}
