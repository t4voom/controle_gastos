import { cn } from '@/lib/cn'

interface PageHeaderProps {
  title: React.ReactNode
  eyebrow?: React.ReactNode
  actions?: React.ReactNode
  className?: string
}

export function PageHeader({ title, eyebrow, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('flex items-end justify-between gap-3 pt-6 pb-5', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-small text-fg-subtle">{eyebrow}</p>}
        <h1 className="truncate text-h1">{title}</h1>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}
