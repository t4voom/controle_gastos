import { motion, useMotionValue, useTransform, type PanInfo } from 'framer-motion'
import { Pencil, Repeat, Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { PAYMENT_LABELS, type Category, type Transaction } from '@/domain/types'
import { cn } from '@/lib/cn'
import { relativeDayLabel } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { firstName, isShared, usePeople } from '@/sync/people'
import { spring } from '@/styles/motion'
import { CategoryAvatar } from './category-avatar'

interface TransactionItemProps {
  tx: Transaction
  category: Category
  onEdit: (tx: Transaction) => void
  onDelete: (tx: Transaction) => void
  showDate?: boolean
}

const THRESHOLD = 88

/**
 * Item de lançamento. Toque = editar · deslizar → editar · deslizar ← excluir.
 */
export function TransactionItem({ tx, category, onEdit, onDelete, showDate }: TransactionItemProps) {
  const x = useMotionValue(0)
  const dragged = useRef(false)
  const editOpacity = useTransform(x, [12, THRESHOLD], [0, 1])
  const deleteOpacity = useTransform(x, [-THRESHOLD, -12], [1, 0])
  const editScale = useTransform(x, [0, THRESHOLD], [0.6, 1])
  const deleteScale = useTransform(x, [-THRESHOLD, 0], [1, 0.6])
  const people = usePeople()
  // Planilha compartilhada: mostra quem lançou.
  const author = tx.authorId && isShared(people) ? people.find((p) => p.id === tx.authorId) : undefined

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x > THRESHOLD) onEdit(tx)
    else if (info.offset.x < -THRESHOLD) onDelete(tx)
    setTimeout(() => (dragged.current = false), 0)
  }

  const meta = [
    category.name,
    tx.payment ? PAYMENT_LABELS[tx.payment] : null,
    tx.installmentTotal ? `${tx.installmentIndex}/${tx.installmentTotal}` : null,
    showDate ? relativeDayLabel(tx.date) : null,
    author ? firstName(author.name) : null,
  ].filter(Boolean)

  const income = tx.type === 'income'

  return (
    <div className="relative overflow-hidden rounded-lg">
      <motion.div style={{ opacity: editOpacity }} className="absolute inset-0 flex items-center rounded-lg bg-accent pl-5 text-accent-fg">
        <motion.span style={{ scale: editScale }} className="flex items-center gap-2 text-small font-medium">
          <Pencil className="size-4" /> Editar
        </motion.span>
      </motion.div>
      <motion.div style={{ opacity: deleteOpacity }} className="absolute inset-0 flex items-center justify-end rounded-lg bg-danger pr-5 text-white">
        <motion.span style={{ scale: deleteScale }} className="flex items-center gap-2 text-small font-medium">
          Excluir <Trash2 className="size-4" />
        </motion.span>
      </motion.div>
      <motion.button
        type="button"
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.55}
        dragTransition={{ bounceStiffness: 500, bounceDamping: 32 }}
        onDragStart={() => (dragged.current = true)}
        onDragEnd={onDragEnd}
        style={{ x }}
        whileTap={{ scale: 0.985 }}
        transition={spring.snappy}
        onClick={() => !dragged.current && onEdit(tx)}
        className="relative flex w-full items-center gap-3 rounded-lg bg-elevated px-1 py-2.5 text-left"
        aria-label={`${tx.description}, ${formatBRL(tx.amountCents)}. Toque para editar.`}
      >
        <CategoryAvatar category={category} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate text-body font-medium">
            <span className="truncate">{tx.description}</span>
            {tx.recurringId && <Repeat className="size-3.5 shrink-0 text-fg-subtle" aria-label="Fixo" />}
          </p>
          <p className="truncate text-small text-fg-subtle">{meta.join(' · ')}</p>
        </div>
        <span className={cn('tabular shrink-0 text-body font-semibold', income ? 'text-income' : 'text-fg')}>
          {formatBRL(tx.amountCents, { signed: income })}
        </span>
      </motion.button>
    </div>
  )
}
