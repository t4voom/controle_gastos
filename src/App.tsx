import { MotionConfig } from 'framer-motion'
import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { bootstrap } from '@/app/bootstrap'
import { AppShell } from '@/components/app/app-shell'
import { Skeleton } from '@/components/ui/skeleton'
import HomePage from '@/features/home/HomePage'
import { useTheme } from '@/lib/theme'

/*
 * O Início vem no pacote principal (abre na hora). As outras telas são
 * carregadas sob demanda — e pré-carregadas logo depois, com o app ocioso.
 * Depois da primeira visita, o service worker serve tudo do cache.
 */
const loaders = {
  transactions: () => import('@/features/transactions/TransactionsPage'),
  summary: () => import('@/features/summary/SummaryPage'),
  budgets: () => import('@/features/budgets/BudgetsPage'),
  more: () => import('@/features/more/MorePage'),
  recurring: () => import('@/features/recurring/RecurringPage'),
  categories: () => import('@/features/categories/CategoriesPage'),
  settings: () => import('@/features/settings/SettingsPage'),
  connect: () => import('@/features/account/ConnectPage'),
  invite: () => import('@/features/account/InvitePage'),
  newPassword: () => import('@/features/account/NewPasswordPage'),
}
const TransactionsPage = lazy(loaders.transactions)
const SummaryPage = lazy(loaders.summary)
const BudgetsPage = lazy(loaders.budgets)
const MorePage = lazy(loaders.more)
const RecurringPage = lazy(loaders.recurring)
const CategoriesPage = lazy(loaders.categories)
const SettingsPage = lazy(loaders.settings)
const ConnectPage = lazy(loaders.connect)
const InvitePage = lazy(loaders.invite)
const NewPasswordPage = lazy(loaders.newPassword)

function prefetchPages() {
  const run = () => Object.values(loaders).forEach((load) => void load().catch(() => {}))
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 4000 })
  else setTimeout(run, 2000)
}

function page(element: React.ReactNode) {
  return <Suspense fallback={<PageFallback />}>{element}</Suspense>
}

function PageFallback() {
  return (
    <div className="space-y-4 pt-6">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-64 w-full rounded-xl" />
      <Skeleton className="h-40 w-full rounded-xl" />
    </div>
  )
}

export function App() {
  useTheme()
  useEffect(() => {
    void bootstrap()
    prefetchPages()
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <HashRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<HomePage />} />
            <Route path="lancamentos" element={page(<TransactionsPage />)} />
            <Route path="resumo" element={page(<SummaryPage />)} />
            <Route path="orcamentos" element={page(<BudgetsPage />)} />
            <Route path="mais" element={page(<MorePage />)} />
            <Route path="fixos" element={page(<RecurringPage />)} />
            <Route path="categorias" element={page(<CategoriesPage />)} />
            <Route path="config" element={page(<SettingsPage />)} />
            <Route path="entrar" element={page(<ConnectPage />)} />
            <Route path="conectar" element={<Navigate to="/entrar" replace />} />
            <Route path="convite" element={page(<InvitePage />)} />
            <Route path="nova-senha" element={page(<NewPasswordPage />)} />
            <Route path="*" element={<HomePage />} />
          </Route>
        </Routes>
      </HashRouter>
    </MotionConfig>
  )
}
