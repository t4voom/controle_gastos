import type { Category } from '@/domain/types'
import { cn } from '@/lib/cn'

const SIZES = {
  sm: 'size-8 rounded-xl text-base',
  md: 'size-11 rounded-2xl text-xl',
  lg: 'size-14 rounded-[20px] text-2xl',
}

/** Emoji da categoria num quadrado com a cor dela, bem suave. */
export function CategoryAvatar({ category, size = 'md', className }: { category: Pick<Category, 'emoji' | 'color'>; size?: keyof typeof SIZES; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn('grid shrink-0 place-items-center leading-none', SIZES[size], className)}
      style={{ background: `${category.color}1f`, boxShadow: `inset 0 0 0 1px ${category.color}2e` }}
    >
      <span>{category.emoji}</span>
    </div>
  )
}
