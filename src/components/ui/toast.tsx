import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { useEffect, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/cn'
import { spring } from '@/styles/motion'

export interface ToastOptions {
  title: string
  description?: string
  variant?: 'success' | 'error' | 'info'
  action?: { label: string; onClick: () => void }
  /** ms (padrão 5000; 0 = não some sozinho). */
  duration?: number
}

interface ToastItem extends ToastOptions {
  id: number
}

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Mostra um toast de qualquer lugar do app. Retorna uma função para fechá-lo. */
export function toast(opts: ToastOptions): () => void {
  const id = nextId++
  items = [...items.slice(-2), { id, variant: 'success', duration: 5000, ...opts }]
  emit()
  return () => dismiss(id)
}

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id)
  emit()
}

const ICONS = {
  success: <CheckCircle2 className="size-5 text-income" />,
  error: <AlertTriangle className="size-5 text-danger" />,
  info: <Info className="size-5 text-accent" />,
}

/** Renderiza os toasts (colocar uma vez no layout). */
export function Toaster() {
  const list = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => items,
  )
  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-0 z-[45] mx-auto flex max-w-md flex-col items-center gap-2 px-4 md:bottom-6"
      style={{ bottom: 'calc(env(safe-area-inset-bottom) + 96px)' }}
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {list.map((t) => (
          <ToastView key={t.id} item={t} />
        ))}
      </AnimatePresence>
    </div>,
    document.body,
  )
}

function ToastView({ item }: { item: ToastItem }) {
  useEffect(() => {
    if (!item.duration) return
    const timer = setTimeout(() => dismiss(item.id), item.duration)
    return () => clearTimeout(timer)
  }, [item.id, item.duration])

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 12, scale: 0.96, transition: { duration: 0.15 } }}
      transition={spring.snappy}
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.6}
      onDragEnd={(_, info) => Math.abs(info.offset.x) > 80 && dismiss(item.id)}
      role={item.variant === 'error' ? 'alert' : 'status'}
      className="glass pointer-events-auto flex w-full items-center gap-3 rounded-2xl py-3 pr-2 pl-4 shadow-float"
    >
      {ICONS[item.variant ?? 'success']}
      <div className="min-w-0 flex-1">
        <p className="truncate text-small font-medium text-fg">{item.title}</p>
        {item.description && <p className="line-clamp-2 text-caption text-fg-muted">{item.description}</p>}
      </div>
      {item.action ? (
        <button
          type="button"
          onClick={() => {
            item.action!.onClick()
            dismiss(item.id)
          }}
          className={cn('h-9 shrink-0 rounded-full px-3.5 text-small font-semibold text-accent transition-colors hover:bg-accent-soft')}
        >
          {item.action.label}
        </button>
      ) : (
        <button
          type="button"
          aria-label="Fechar aviso"
          onClick={() => dismiss(item.id)}
          className="grid size-9 shrink-0 place-items-center rounded-full text-fg-subtle hover:text-fg"
        >
          <X className="size-4" />
        </button>
      )}
    </motion.div>
  )
}
