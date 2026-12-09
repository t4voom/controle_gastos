import { AnimatePresence, motion } from 'framer-motion'
import { useEffect } from 'react'
import { Navigate, useLocation, useNavigate, useOutlet } from 'react-router'
import { TransactionEditorProvider } from '@/features/transactions/TransactionEditor'
import { consumePasswordRecovery, passwordRecovery } from '@/sync/auth'
import { isSignedIn, useSession } from '@/sync/session'
import { supabaseConfigured } from '@/sync/supabase'
import { pageTransition } from '@/styles/motion'
import { Toaster } from '../ui/toast'
import { BottomNav } from './bottom-nav'

/** Telas abertas sem estar logado. */
const PUBLIC_ROUTES = new Set(['/entrar', '/convite', '/nova-senha'])

/** Estrutura comum: conteúdo com transição entre telas + navegação + toasts. */
export function AppShell() {
  const location = useLocation()
  const outlet = useOutlet()
  const navigate = useNavigate()
  const session = useSession()
  // Com o Supabase ligado, sem conta só dá para entrar (ou usar um convite).
  const locked = supabaseConfigured() && !isSignedIn(session)

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [location.pathname])

  // Link de "esqueci a senha" aberto: vai direto para a tela de nova senha.
  useEffect(() => {
    const go = () => {
      if (consumePasswordRecovery()) navigate('/nova-senha', { replace: true })
    }
    go()
    const off = passwordRecovery.on(go)
    return () => {
      off()
    }
  }, [navigate])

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
