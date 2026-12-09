import { AnimatePresence, motion } from 'framer-motion'
import { useEffect } from 'react'
import { Navigate, useLocation, useOutlet } from 'react-router'
import { TransactionEditorProvider } from '@/features/transactions/TransactionEditor'
import { fixedSheetsUrl, isSignedIn } from '@/sync/config'
import { useSheetsConfig } from '@/sync/useConfig'
import { pageTransition } from '@/styles/motion'
import { Toaster } from '../ui/toast'
import { BottomNav } from './bottom-nav'

/** Telas abertas sem conta quando o app é de uma planilha só. */
const PUBLIC_ROUTES = new Set(['/entrar', '/conectar', '/convite'])

/** Estrutura comum: conteúdo com transição entre telas + navegação + toasts. */
export function AppShell() {
  const location = useLocation()
  const outlet = useOutlet()
  const config = useSheetsConfig()
  // App de uma planilha só (fixa no deploy): sem conta, só dá para entrar.
  const locked = !!fixedSheetsUrl() && !isSignedIn(config)

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [location.pathname])

  if (locked && !PUBLIC_ROUTES.has(location.pathname)) return <Navigate to="/entrar" replace />

  return (
    <TransactionEditorProvider>
      <div className="min-h-dvh pr-safe pl-safe md:pl-[120px]">
        <main
          className="mx-auto w-full max-w-md px-4 pt-safe md:max-w-4xl md:px-8"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 112px)' }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={location.pathname} {...pageTransition}>
              {outlet}
            </motion.div>
          </AnimatePresence>
        </main>
        {!locked && <BottomNav />}
        <Toaster />
      </div>
    </TransactionEditorProvider>
  )
}
