import { LayoutGroup, motion } from 'framer-motion'
import { Home, LayoutGrid, PieChart, ReceiptText, Target } from 'lucide-react'
import { NavLink, useLocation } from 'react-router'
import { cn } from '@/lib/cn'
import { spring } from '@/styles/motion'

const ITEMS = [
  { to: '/', label: 'Início', icon: Home, match: (p: string) => p === '/' },
  { to: '/lancamentos', label: 'Lançamentos', icon: ReceiptText, match: (p: string) => p.startsWith('/lancamentos') },
  { to: '/resumo', label: 'Resumo', icon: PieChart, match: (p: string) => p.startsWith('/resumo') },
  { to: '/orcamentos', label: 'Orçamentos', icon: Target, match: (p: string) => p.startsWith('/orcamentos') },
  {
    to: '/mais',
    label: 'Mais',
    icon: LayoutGrid,
    match: (p: string) => ['/mais', '/fixos', '/categorias', '/config'].some((r) => p.startsWith(r)),
  },
]

/**
 * Navegação flutuante de vidro: barra inferior no celular, trilho lateral no desktop.
 */
export function BottomNav() {
  const { pathname } = useLocation()
  return (
    <LayoutGroup id="nav">
      <nav
        aria-label="Navegação principal"
        className={cn(
          'glass fixed z-40 shadow-float',
          // celular: pílula inferior
          'inset-x-3 mx-auto max-w-md rounded-full p-1.5',
          // desktop: trilho lateral
          'md:inset-x-auto md:top-1/2 md:left-5 md:max-w-none md:-translate-y-1/2 md:rounded-[28px] md:p-2',
        )}
        style={{ bottom: 'calc(env(safe-area-inset-bottom) + 12px)' }}
      >
        <ul className="flex items-stretch justify-between md:flex-col md:gap-1">
          {ITEMS.map(({ to, label, icon: Icon, match }) => {
            const active = match(pathname)
            return (
              <li key={to} className="flex-1">
                <NavLink
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-full transition-colors md:size-[72px] md:rounded-[22px]',
                    active ? 'text-fg' : 'text-fg-subtle hover:text-fg-muted',
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-pill"
                      transition={spring.snappy}
                      className="absolute inset-0 rounded-full bg-fg/[0.07] md:rounded-[22px]"
                    />
                  )}
                  <motion.span whileTap={{ scale: 0.85 }} transition={spring.snappy} className="relative">
                    <Icon className={cn('size-[22px]', active && 'text-accent')} strokeWidth={active ? 2.3 : 1.9} />
                  </motion.span>
                  <span className="relative text-[10px] font-medium leading-none tracking-wide">{label}</span>
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>
    </LayoutGroup>
  )
}
