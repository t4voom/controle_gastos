import { motion } from 'framer-motion'
import { cn } from '@/lib/cn'
import { spring } from '@/styles/motion'

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: string
  id?: string
  className?: string
}

export function Switch({ checked, onChange, label, id, className }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors',
        checked ? 'border-transparent bg-accent' : 'border-line-strong bg-surface-2',
        className,
      )}
    >
      <motion.span
        layout
        transition={spring.snappy}
        className={cn('block size-5 rounded-full bg-white shadow', checked ? 'ml-6' : 'ml-1')}
      />
    </button>
  )
}
