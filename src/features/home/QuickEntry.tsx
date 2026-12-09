import { AnimatePresence, motion, useAnimationControls } from 'framer-motion'
import { ArrowUp, CalendarDays, CreditCard, Layers, SlidersHorizontal, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CategoryPicker } from '@/components/app/category-picker'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { useCategories } from '@/db/hooks'
import { createTransactions, learnFromCategoryChange } from '@/db/mutations'
import { entryToDrafts, splitAmount } from '@/domain/installments'
import { parseEntry } from '@/domain/parser/parseEntry'
import { PAYMENT_LABELS } from '@/domain/types'
import { cn } from '@/lib/cn'
import { parseISODate, todayISO } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { uuid } from '@/lib/id'
import { spring } from '@/styles/motion'
import { undoCreate } from '../transactions/actions'
import { useTransactionEditor } from '../transactions/TransactionEditor'

const EXAMPLES = ['25 gasolina', '12,50 almoço ontem', '+3000 salário', '200 tênis 3x', '40 mercado sexta', '30 pizza pix']

/**
 * Entrada rápida em linguagem natural. Digita, vê a prévia, Enter salva.
 */
export function QuickEntry() {
  const categories = useCategories()
  const { openNew } = useTransactionEditor()
  const [text, setText] = useState('')
  const [override, setOverride] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [focused, setFocused] = useState(false)
  const [exampleIndex, setExampleIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const shake = useAnimationControls()
  const today = todayISO()

  const parsed = useMemo(() => (categories ? parseEntry(text, { categories, now: parseISODate(today) }) : null), [text, categories, today])
  const category = override ? (categories?.find((c) => c.id === override) ?? parsed?.category) : parsed?.category
  const hasText = text.trim().length > 0

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (hasText) return
    const t = setInterval(() => setExampleIndex((i) => (i + 1) % EXAMPLES.length), 2800)
    return () => clearInterval(t)
  }, [hasText])

  const reset = () => {
    setText('')
    setOverride(null)
  }

  const save = async () => {
    if (!parsed || !category) return
    if (!parsed.valid) {
      void shake.start({ x: [0, -8, 8, -5, 5, 0], transition: { duration: 0.35 } })
      return
    }
    const drafts = entryToDrafts(parsed, { newId: uuid, categoryId: category.id })
    const created = await createTransactions(drafts)
    // A pessoa corrigiu a categoria na prévia: o app aprende.
    if (override && override !== parsed.category.id && parsed.description) {
      await learnFromCategoryChange(parsed.description, override)
    }
    const total = formatBRL(parsed.amountCents ?? 0)
    toast({
      title: drafts.length > 1 ? `${drafts.length} parcelas salvas` : parsed.type === 'income' ? 'Entrada salva' : 'Gasto salvo',
      description: `${total} · ${category.emoji} ${category.name} · ${parsed.dateLabel}`,
      action: { label: 'Desfazer', onClick: () => void undoCreate(created.map((t) => t.id)) },
    })
    reset()
    inputRef.current?.focus({ preventScroll: true })
  }

  const openDetails = () => {
    openNew({
      type: parsed?.type,
      amountCents: parsed?.amountCents ?? undefined,
      description: parsed?.description,
      categoryId: category?.id,
      date: parsed?.date,
    })
    reset()
  }

  const income = parsed?.type === 'income'

  return (
    <section aria-label="Lançamento rápido">
      <motion.form
        animate={shake}
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        className={cn(
          'relative flex items-center gap-2 rounded-xl border bg-elevated p-2 pl-5 shadow-card transition-[border-color,box-shadow] duration-300',
          focused ? 'border-accent/50 shadow-accent ring-4 ring-accent/10' : 'border-line',
        )}
      >
        <Sparkles className={cn('size-5 shrink-0 transition-colors', focused ? 'text-accent' : 'text-fg-subtle')} aria-hidden />
        <div className="relative min-w-0 flex-1">
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            enterKeyHint="send"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Digite um lançamento, por exemplo: 25 gasolina"
            className="h-12 w-full bg-transparent text-[22px] font-medium tracking-tight text-fg outline-none placeholder:text-transparent"
            placeholder="25 gasolina"
          />
          {!hasText && (
            <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 flex items-center overflow-hidden text-[22px] font-medium tracking-tight text-fg-subtle">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={exampleIndex}
                  initial={{ y: 18, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -18, opacity: 0 }}
                  transition={spring.smooth}
                  className="whitespace-nowrap"
                >
                  {EXAMPLES[exampleIndex]}
                </motion.span>
              </AnimatePresence>
            </div>
          )}
        </div>
        <AnimatePresence mode="popLayout" initial={false}>
          {hasText ? (
            <motion.button
              key="send"
              type="submit"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              whileTap={{ scale: 0.88 }}
              transition={spring.snappy}
              aria-label="Salvar lançamento"
              className={cn(
                'grid size-12 shrink-0 place-items-center rounded-[18px] transition-colors',
                parsed?.valid ? 'bg-accent text-accent-fg shadow-accent' : 'bg-surface-2 text-fg-subtle',
              )}
            >
              <ArrowUp className="size-5" strokeWidth={2.5} />
            </motion.button>
          ) : (
            <motion.button
              key="details"
              type="button"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              whileTap={{ scale: 0.88 }}
              transition={spring.snappy}
              onClick={openDetails}
              aria-label="Abrir formulário completo"
              className="grid size-12 shrink-0 place-items-center rounded-[18px] text-fg-subtle transition-colors hover:bg-surface hover:text-fg"
            >
              <SlidersHorizontal className="size-5" />
            </motion.button>
          )}
        </AnimatePresence>
      </motion.form>

      {/* Prévia animada / exemplos */}
      <div className="mt-3 min-h-9" aria-live="polite">
        <AnimatePresence mode="popLayout" initial={false}>
          {hasText && parsed && category ? (
            <motion.div key="preview" className="flex flex-wrap items-center gap-1.5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <PreviewChip key="amount" strong tone={parsed.amountCents ? (income ? 'income' : 'default') : 'muted'}>
                {parsed.amountCents ? `${income ? '+' : ''}${formatBRL(parsed.amountCents)}` : 'Digite um valor'}
              </PreviewChip>
              <PreviewChip
                key="category"
                onClick={() => setPicking(true)}
                dashed={!parsed.categoryMatched && !override}
                ariaLabel={`Categoria: ${category.name}. Toque para trocar.`}
              >
                <span aria-hidden>{category.emoji}</span> {category.name}
                {!parsed.categoryMatched && !override && <span className="text-accent">· escolher</span>}
              </PreviewChip>
              <PreviewChip key={`date-${parsed.date}`}>
                <CalendarDays className="size-3.5 text-fg-subtle" /> {parsed.dateLabel}
              </PreviewChip>
              {parsed.payment && (
                <PreviewChip key="payment">
                  <CreditCard className="size-3.5 text-fg-subtle" /> {PAYMENT_LABELS[parsed.payment]}
                </PreviewChip>
              )}
              {parsed.installments > 1 && parsed.amountCents && (
                <PreviewChip key="installments">
                  <Layers className="size-3.5 text-fg-subtle" /> {parsed.installments}x de {formatBRL(splitAmount(parsed.amountCents, parsed.installments)[0])}
                </PreviewChip>
              )}
              {income && (
                <PreviewChip key="income" tone="income">
                  Entrada
                </PreviewChip>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="examples"
              className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <span className="flex shrink-0 items-center pr-1 text-small text-fg-subtle">Experimente:</span>
              {EXAMPLES.slice(0, 4).map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setText(ex)
                    inputRef.current?.focus()
                  }}
                  className="h-8 shrink-0 rounded-full border border-line px-3 text-small text-fg-muted transition-colors hover:bg-surface hover:text-fg"
                >
                  {ex}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <Sheet open={picking} onClose={() => setPicking(false)} title="Escolher categoria" description="O app vai lembrar da próxima vez.">
        {categories && (
          <CategoryPicker
            categories={categories}
            value={category?.id ?? ''}
            kind={parsed?.type}
            onChange={(id) => {
              setOverride(id)
              setPicking(false)
              inputRef.current?.focus({ preventScroll: true })
            }}
          />
        )}
      </Sheet>
    </section>
  )
}

interface PreviewChipProps {
  children: React.ReactNode
  strong?: boolean
  dashed?: boolean
  tone?: 'default' | 'income' | 'muted'
  onClick?: () => void
  ariaLabel?: string
}

function PreviewChip({ children, strong, dashed, tone = 'default', onClick, ariaLabel }: PreviewChipProps) {
  const Comp = onClick ? motion.button : motion.span
  return (
    <Comp
      layout
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-label={ariaLabel}
      initial={{ opacity: 0, scale: 0.85, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.85 }}
      whileTap={onClick ? { scale: 0.94 } : undefined}
      transition={spring.snappy}
      className={cn(
        'tabular inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-small',
        strong ? 'font-semibold' : 'font-medium',
        dashed ? 'border-dashed border-accent/50 bg-accent-soft' : 'border-line bg-surface',
        tone === 'income' && 'text-income',
        tone === 'muted' && 'text-fg-subtle',
        tone === 'default' && 'text-fg',
        onClick && 'cursor-pointer hover:border-line-strong',
      )}
    >
      {children}
    </Comp>
  )
}
