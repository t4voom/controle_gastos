import { motion } from 'framer-motion'
import { cn } from '@/lib/cn'
import { fadeUp } from '@/styles/motion'

interface EmptyStateProps {
  icon: React.ReactNode
  title: string
  description?: React.ReactNode
  action?: React.ReactNode
  className?: string
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <motion.div {...fadeUp} className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      <div className="mb-4 grid size-14 place-items-center rounded-2xl border border-line bg-surface text-fg-muted [&_svg]:size-6">
        {icon}
      </div>
      <p className="text-body font-medium">{title}</p>
      {description && <p className="mt-1 max-w-xs text-small text-fg-subtle">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  )
}
