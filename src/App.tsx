import { MotionConfig } from 'framer-motion'
import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Route, Routes } from 'react-router'
import { bootstrap } from '@/app/bootstrap'
import { AppShell } from '@/components/app/app-shell'
import { Skeleton } from '@/components/ui/skeleton'
import BudgetsPage from '@/features/budgets/BudgetsPage'
import CategoriesPage from '@/features/categories/CategoriesPage'
import HomePage from '@/features/home/HomePage'
import MorePage from '@/features/more/MorePage'
import RecurringPage from '@/features/recurring/RecurringPage'
import SettingsPage from '@/features/settings/SettingsPage'
import TransactionsPage from '@/features/transactions/TransactionsPage'
import { useTheme } from '@/lib/theme'

// Gráficos pesados (Recharts) só carregam quando a tela é aberta.
const SummaryPage = lazy(() => import('@/features/summary/SummaryPage'))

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
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <HashRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<HomePage />} />
            <Route path="lancamentos" element={<TransactionsPage />} />
            <Route
              path="resumo"
              element={
                <Suspense fallback={<PageFallback />}>
                  <SummaryPage />
                </Suspense>
              }
            />
            <Route path="orcamentos" element={<BudgetsPage />} />
            <Route path="mais" element={<MorePage />} />
            <Route path="fixos" element={<RecurringPage />} />
            <Route path="categorias" element={<CategoriesPage />} />
            <Route path="config" element={<SettingsPage />} />
            <Route path="*" element={<HomePage />} />
          </Route>
        </Routes>
      </HashRouter>
    </MotionConfig>
  )
}
