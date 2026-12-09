import { ensureDefaultCategories, generateDueRecurring } from '@/db/mutations'
import { todayISO } from '@/lib/dates'
import { watchAuth } from '@/sync/auth'
import { startAutoSync } from '@/sync/engine'

let started: Promise<void> | null = null
let generating = false

/** Lança fixos vencidos. Seguro repetir: os ids são determinísticos. */
async function launchDueRecurring() {
  if (generating) return
  generating = true
  try {
    await generateDueRecurring(todayISO())
  } finally {
    generating = false
  }
}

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
    // Antes de tudo: o Supabase lê o link do e-mail (?code=…) e avisa se a sessão caiu.
    watchAuth()
    await ensureDefaultCategories()
    await launchDueRecurring()
    startAutoSync()

    // App aberto de um dia para o outro: ao voltar para ele, lança o que venceu.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void launchDueRecurring()
    })
    // (Fixos criados em outro aparelho: o motor de sync lança após cada pull.)
  })()
  return started
}
