import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { cn } from '@/lib/cn'

interface SettingsRowProps {
  icon: React.ReactNode
  label: string
  hint?: React.ReactNode
  onClick?: () => void
  /** Vira um link interno (com seta) em vez de botão. */
  to?: string
  disabled?: boolean
  tone?: 'danger'
  trailing?: React.ReactNode
}

/** Linha de menu: ícone redondo, título, dica e ação. */
export function SettingsRow({ icon, label, hint, onClick, to, disabled, tone, trailing }: SettingsRowProps) {
  const className = 'flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-surface disabled:opacity-50'
  const content = (
    <>
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-full bg-surface [&_svg]:size-[18px]', tone === 'danger' ? 'text-danger' : 'text-fg-muted')}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-body font-medium', tone === 'danger' && 'text-danger')}>{label}</span>
        {hint && <span className="block text-small text-fg-subtle">{hint}</span>}
      </span>
      {trailing}
      {to && <ChevronRight className="size-4 shrink-0 text-fg-subtle" />}
    </>
  )
  if (to) {
    return (
      <Link to={to} className={className}>
        {content}
      </Link>
    )
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={className}>
      {content}
    </button>
  )
}
