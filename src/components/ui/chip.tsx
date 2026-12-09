import { motion, type HTMLMotionProps } from 'framer-motion'
import { forwardRef } from 'react'
import { cn } from '@/lib/cn'
import { spring, tapSmall } from '@/styles/motion'

type ChipProps = HTMLMotionProps<'button'> & { selected?: boolean; color?: string; children?: React.ReactNode }

/** Pílula selecionável (filtros, formas de pagamento, categorias). */
export const Chip = forwardRef<HTMLButtonElement, ChipProps>(function Chip(
  { selected, color, className, style, type = 'button', ...props },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      type={type}
      whileTap={tapSmall}
      transition={spring.snappy}
      aria-pressed={selected}
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-small font-medium transition-colors',
        selected
          ? color
            ? 'border-transparent text-fg'
            : 'border-accent/40 bg-accent-soft text-fg'
          : 'border-line bg-surface text-fg-muted hover:text-fg',
        className,
      )}
      style={selected && color ? { background: `${color}26`, borderColor: `${color}66`, ...style } : style}
      {...props}
    />
  )
})
