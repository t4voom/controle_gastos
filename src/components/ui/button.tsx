import { cva, type VariantProps } from 'class-variance-authority'
import { motion, type HTMLMotionProps } from 'framer-motion'
import { forwardRef } from 'react'
import { cn } from '@/lib/cn'
import { spring, tap } from '@/styles/motion'

const buttonVariants = cva(
  'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-medium outline-none transition-colors disabled:pointer-events-none disabled:opacity-40 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-accent-fg shadow-accent hover:bg-accent-strong',
        secondary: 'bg-surface text-fg border border-line hover:bg-surface-2',
        ghost: 'text-fg-muted hover:bg-surface hover:text-fg',
        outline: 'border border-line-strong text-fg hover:bg-surface',
        danger: 'bg-danger text-white hover:opacity-90',
        'danger-soft': 'bg-danger-soft text-danger hover:bg-danger/20',
        'accent-soft': 'bg-accent-soft text-accent hover:bg-accent/20',
      },
      size: {
        sm: 'h-9 rounded-full px-3.5 text-small [&_svg]:size-4',
        md: 'h-11 rounded-full px-5 text-body [&_svg]:size-[18px]',
        lg: 'h-14 rounded-full px-6 text-[17px] [&_svg]:size-5',
        icon: 'size-11 rounded-full [&_svg]:size-5',
        'icon-sm': 'size-9 rounded-full [&_svg]:size-[18px]',
      },
      block: { true: 'w-full' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export type ButtonProps = Omit<HTMLMotionProps<'button'>, 'children'> &
  VariantProps<typeof buttonVariants> & { children?: React.ReactNode }

/** Botão com microinteração de toque (escala) — padrão shadcn + Framer Motion. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, block, type = 'button', ...props },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      type={type}
      whileTap={props.disabled ? undefined : tap}
      transition={spring.snappy}
      className={cn(buttonVariants({ variant, size, block }), className)}
      {...props}
    />
  )
})

export { buttonVariants }
