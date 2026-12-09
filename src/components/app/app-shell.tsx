import { AnimatePresence, motion } from 'framer-motion'
import { useEffect } from 'react'
import { useLocation, useOutlet } from 'react-router'
import { TransactionEditorProvider } from '@/features/transactions/TransactionEditor'
import { pageTransition } from '@/styles/motion'
import { Toaster } from '../ui/toast'
import { BottomNav } from './bottom-nav'

/** Estrutura comum: conteúdo com transição entre telas + navegação + toasts. */
export function AppShell() {
  const location = useLocation()
  const outlet = useOutlet()

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [location.pathname])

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
        <BottomNav />
        <Toaster />
      </div>
    </TransactionEditorProvider>
  )
}
