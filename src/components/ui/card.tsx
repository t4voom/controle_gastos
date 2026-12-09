import { motion, type HTMLMotionProps } from 'framer-motion'
import { forwardRef } from 'react'
import { cn } from '@/lib/cn'

export const Card = forwardRef<HTMLDivElement, HTMLMotionProps<'div'>>(function Card({ className, ...props }, ref) {
  return (
    <motion.div
      ref={ref}
      className={cn('rounded-xl border border-line bg-elevated p-5 shadow-card', className)}
      {...props}
    />
  )
})

export function CardTitle({ className, children, action }: { className?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className={cn('mb-4 flex items-center justify-between gap-3', className)}>
      <h2 className="text-small font-medium text-fg-muted">{children}</h2>
      {action}
    </div>
  )
}

/** Rótulo pequeno em maiúsculas (ex.: "SALDO DE DEZEMBRO"). */
export function Eyebrow({ className, children }: { className?: string; children: React.ReactNode }) {
  return <p className={cn('text-caption font-medium uppercase text-fg-subtle', className)}>{children}</p>
}
