import { AnimatePresence, motion, useDragControls, type PanInfo } from 'framer-motion'
import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/cn'
import { spring } from '@/styles/motion'

interface SheetProps {
  open: boolean
  onClose: () => void
  title?: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  /** Rodapé fixo (botões de ação). */
  footer?: React.ReactNode
  className?: string
  /** Esconde o botão X (o arraste e o fundo continuam fechando). */
  hideClose?: boolean
}

/**
 * Painel que sobe de baixo (bottom sheet). Fecha arrastando para baixo,
 * tocando fora ou com Esc. No iPhone, sobe junto com o teclado.
 */
export function Sheet({ open, onClose, title, description, children, footer, className, hideClose }: SheetProps) {
  const titleId = useId()
  const controls = useDragControls()
  const panelRef = useRef<HTMLDivElement>(null)
  const keyboard = useKeyboardInset(open)

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    // Foca o painel, a menos que um campo já tenha pedido foco (autoFocus).
    const t = setTimeout(() => {
      if (panelRef.current && !panelRef.current.contains(document.activeElement)) panelRef.current.focus({ preventScroll: true })
    }, 50)
    return () => {
      clearTimeout(t)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.({ preventScroll: true })
    }
  }, [open, onClose])

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 120 || info.velocity.y > 600) onClose()
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50" role="presentation">
          <motion.div
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            tabIndex={-1}
            className={cn(
              'absolute inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl border border-b-0 border-line-strong bg-elevated shadow-float outline-none',
              'md:bottom-6 md:rounded-2xl md:border-b',
              className,
            )}
            style={{ marginBottom: keyboard }}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={spring.sheet}
            drag="y"
            dragListener={false}
            dragControls={controls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={onDragEnd}
          >
            <div
              className="shrink-0 cursor-grab touch-none px-5 pt-3 active:cursor-grabbing"
              onPointerDown={(e) => controls.start(e)}
            >
              <div className="mx-auto h-1.5 w-10 rounded-full bg-line-strong" />
              {(title || !hideClose) && (
                <div className="mt-3 flex items-start justify-between gap-4 pb-2">
                  <div className="min-w-0">
                    {title && (
                      <h2 id={titleId} className="text-h2">
                        {title}
                      </h2>
                    )}
                    {description && <p className="mt-1 text-small text-fg-muted">{description}</p>}
                  </div>
                  {!hideClose && (
                    <button
                      type="button"
                      onClick={onClose}
                      onPointerDown={(e) => e.stopPropagation()}
                      aria-label="Fechar"
                      className="-mr-1 grid size-9 shrink-0 place-items-center rounded-full bg-surface text-fg-muted transition-colors hover:text-fg"
                    >
                      <X className="size-[18px]" />
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
            {footer && (
              <div className="shrink-0 border-t border-line px-5 pt-3" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
                {footer}
              </div>
            )}
            {!footer && <div className="pb-safe" />}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** Altura do teclado virtual (iOS não redimensiona a página sozinho). */
function useKeyboardInset(active: boolean): number {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!active || !vv) return
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)))
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      setInset(0)
    }
  }, [active])
  return inset
}
