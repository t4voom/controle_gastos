import { LayoutGroup, motion } from 'framer-motion'
import { useId } from 'react'
import { cn } from '@/lib/cn'
import { spring } from '@/styles/motion'

interface Option<T extends string> {
  value: T
  label: React.ReactNode
}

interface SegmentedProps<T extends string> {
  value: T
  onChange: (value: T) => void
  options: Option<T>[]
  className?: string
  size?: 'sm' | 'md'
  'aria-label'?: string
}

/** Controle segmentado com "pílula" deslizante. */
export function Segmented<T extends string>({ value, onChange, options, className, size = 'md', ...rest }: SegmentedProps<T>) {
  const id = useId()
  return (
    <LayoutGroup id={id}>
      <div role="radiogroup" aria-label={rest['aria-label']} className={cn('flex rounded-full border border-line bg-surface p-1', className)}>
        {options.map((o) => {
          const active = o.value === value
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.value)}
              className={cn(
                'relative flex-1 rounded-full font-medium transition-colors',
                size === 'sm' ? 'h-8 px-3 text-small' : 'h-10 px-4 text-body',
                active ? 'text-fg' : 'text-fg-subtle hover:text-fg-muted',
              )}
            >
              {active && (
                <motion.span
                  layoutId="pill"
                  transition={spring.snappy}
                  className="absolute inset-0 rounded-full border border-line-strong bg-elevated shadow-card"
                />
              )}
              <span className="relative z-10 inline-flex items-center justify-center gap-1.5">{o.label}</span>
            </button>
          )
        })}
      </div>
    </LayoutGroup>
  )
}
