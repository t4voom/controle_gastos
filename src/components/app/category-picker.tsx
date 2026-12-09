import { motion } from 'framer-motion'
import type { Category, CategoryKind } from '@/domain/types'
import { cn } from '@/lib/cn'
import { spring, tapSmall } from '@/styles/motion'

interface CategoryPickerProps {
  categories: Category[]
  value: string
  onChange: (id: string) => void
  /** Mostra primeiro as categorias deste tipo. */
  kind?: CategoryKind
}

/** Grade de categorias para escolher com um toque. */
export function CategoryPicker({ categories, value, onChange, kind }: CategoryPickerProps) {
  const sorted = kind ? [...categories].sort((a, b) => Number(b.kind === kind) - Number(a.kind === kind) || a.order - b.order) : categories
  return (
    <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Categoria">
      {sorted.map((c) => {
        const selected = c.id === value
        return (
          <motion.button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={selected}
            whileTap={tapSmall}
            transition={spring.snappy}
            onClick={() => onChange(c.id)}
            className={cn(
              'flex flex-col items-center gap-1.5 rounded-lg border px-1 py-2.5 transition-colors',
              selected ? 'border-transparent' : 'border-line bg-surface hover:bg-surface-2',
            )}
            style={selected ? { background: `${c.color}24`, boxShadow: `inset 0 0 0 1.5px ${c.color}` } : undefined}
          >
            <span className="text-2xl leading-none">{c.emoji}</span>
            <span className={cn('w-full truncate text-center text-[11px] font-medium', selected ? 'text-fg' : 'text-fg-muted')}>{c.name}</span>
          </motion.button>
        )
      })}
    </div>
  )
}
