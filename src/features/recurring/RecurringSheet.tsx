import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { CategoryPicker } from '@/components/app/category-picker'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Field, Input } from '@/components/ui/input'
import { MoneyInput } from '@/components/ui/money-input'
import { Segmented } from '@/components/ui/segmented'
import { Sheet } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { toast } from '@/components/ui/toast'
import { useCategories } from '@/db/hooks'
import { deleteRecurring, generateDueRecurring, saveRecurring } from '@/db/mutations'
import { categorize, OUTROS_ID } from '@/domain/categories'
import { occurrenceDate } from '@/domain/recurring'
import { PAYMENT_LABELS, PAYMENT_METHODS, type PaymentMethod, type Recurring, type TxType } from '@/domain/types'
import { cn } from '@/lib/cn'
import { addMonthKey, monthKey, monthLabel, todayISO } from '@/lib/dates'
import { formatBRL } from '@/lib/format'

interface RecurringSheetProps {
  open: boolean
  onClose: () => void
  item: Recurring | null
}

interface FormState {
  type: TxType
  amountCents: number
  description: string
  categoryId: string
  categoryTouched: boolean
  payment: PaymentMethod | null
  dayOfMonth: number
  active: boolean
  endMonth: string | null
  launchNow: boolean
}

function initial(item: Recurring | null, today: string): FormState {
  if (item) {
    return { ...item, categoryTouched: true, launchNow: true }
  }
  return {
    type: 'expense',
    amountCents: 0,
    description: '',
    categoryId: OUTROS_ID,
    categoryTouched: false,
    payment: null,
    dayOfMonth: Number(today.slice(8, 10)),
    active: true,
    endMonth: null,
    launchNow: true,
  }
}

/** Criar/editar um fixo (aluguel, assinatura, salário…). */
export function RecurringSheet({ open, onClose, item }: RecurringSheetProps) {
  const today = todayISO()
  const thisMonth = monthKey(today)
  const categories = useCategories()
  const [form, setForm] = useState(() => initial(item, today))
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }))

  // Dia de hoje já passou (ou é hoje)? Então dá para lançar este mês agora.
  const alreadyDue = !item && occurrenceDate(form, thisMonth) <= today
  const valid = form.amountCents > 0 && form.description.trim().length > 0

  const onDescription = (description: string) => {
    // Sugere a categoria pelo nome enquanto a pessoa não escolheu uma.
    if (!form.categoryTouched && categories) {
      const match = categorize(description, categories.filter((c) => c.kind === form.type))
      set({ description, categoryId: match?.category.id ?? (form.type === 'income' ? 'cat-salario' : OUTROS_ID) })
    } else set({ description })
  }

  const save = async () => {
    if (!valid || saving) return
    setSaving(true)
    try {
      const startMonth = item ? item.startMonth : alreadyDue && !form.launchNow ? addMonthKey(thisMonth, 1) : thisMonth
      await saveRecurring({
        id: item?.id,
        type: form.type,
        amountCents: form.amountCents,
        description: form.description.trim(),
        categoryId: form.categoryId,
        payment: form.payment,
        dayOfMonth: form.dayOfMonth,
        startMonth,
        endMonth: form.endMonth && form.endMonth >= startMonth ? form.endMonth : form.endMonth ? startMonth : null,
        active: form.active,
      })
      const created = await generateDueRecurring(today)
      toast({
        title: item ? 'Fixo atualizado' : 'Fixo criado',
        description: created.length ? `${created.length === 1 ? 'Lançado' : `${created.length} lançamentos feitos`} agora.` : 'Será lançado automaticamente no dia.',
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!item) return
    await deleteRecurring(item.id)
    toast({ title: 'Fixo excluído', description: 'Os lançamentos já feitos continuam na lista.' })
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={item ? 'Editar fixo' : 'Novo fixo'}
      description={item ? 'Mudanças valem para os próximos meses.' : 'Lançado sozinho todo mês, no dia escolhido.'}
      footer={
        confirmDelete ? (
          <div className="space-y-2">
            <p className="text-center text-small text-fg-muted">Excluir "{item?.description}"? Os lançamentos já feitos continuam.</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                Cancelar
              </Button>
              <Button variant="danger" onClick={remove}>
                Excluir
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            {item && (
              <Button variant="danger-soft" size="icon" aria-label="Excluir fixo" onClick={() => setConfirmDelete(true)}>
                <Trash2 />
              </Button>
            )}
            <Button block disabled={!valid || saving} onClick={save}>
              {item ? 'Salvar' : 'Criar fixo'}
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-5 pb-2">
        <Segmented
          aria-label="Tipo"
          value={form.type}
          onChange={(type) => set({ type, categoryTouched: false, categoryId: type === 'income' ? 'cat-salario' : OUTROS_ID })}
          options={[
            { value: 'expense', label: 'Gasto' },
            { value: 'income', label: 'Entrada' },
          ]}
        />

        <MoneyInput valueCents={form.amountCents} onChangeCents={(amountCents) => set({ amountCents })} size="xl" tone={form.type} aria-label="Valor" />

        <Field label="Descrição">
          {(id) => (
            <Input id={id} value={form.description} onChange={(e) => onDescription(e.target.value)} placeholder={form.type === 'income' ? 'Salário' : 'Aluguel, Netflix, academia…'} maxLength={80} />
          )}
        </Field>

        {categories && (
          <div className="space-y-2">
            <p className="text-small font-medium text-fg-muted">Categoria</p>
            <CategoryPicker categories={categories} value={form.categoryId} onChange={(categoryId) => set({ categoryId, categoryTouched: true })} kind={form.type} />
          </div>
        )}

        <div className="space-y-2">
          <p className="text-small font-medium text-fg-muted">
            Todo dia <span className="tabular text-fg">{form.dayOfMonth}</span>
          </p>
          <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label="Dia do mês">
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={form.dayOfMonth === d}
                onClick={() => set({ dayOfMonth: d })}
                className={cn(
                  'tabular h-9 rounded-md text-small font-medium transition-colors',
                  form.dayOfMonth === d ? 'bg-accent text-accent-fg' : 'bg-surface text-fg-muted hover:bg-surface-2',
                )}
              >
                {d}
              </button>
            ))}
          </div>
          {form.dayOfMonth > 28 && <p className="text-caption text-fg-subtle">Em meses mais curtos, lança no último dia do mês.</p>}
        </div>

        <div className="space-y-2">
          <p className="text-small font-medium text-fg-muted">Forma de pagamento</p>
          <div className="flex flex-wrap gap-2">
            {PAYMENT_METHODS.map((p) => (
              <Chip key={p} selected={form.payment === p} onClick={() => set({ payment: form.payment === p ? null : p })}>
                {PAYMENT_LABELS[p]}
              </Chip>
            ))}
          </div>
        </div>

        <div className="divide-y divide-line rounded-lg border border-line bg-surface/50">
          {alreadyDue && (
            <label className="flex items-center justify-between gap-3 px-4 py-3">
              <span>
                <span className="block text-body">Lançar já em {monthLabel(thisMonth, { withYear: false })}</span>
                <span className="block text-caption text-fg-subtle">
                  O dia {form.dayOfMonth} já chegou. Desligado, começa no mês que vem.
                </span>
              </span>
              <Switch checked={form.launchNow} onChange={(launchNow) => set({ launchNow })} label="Lançar já neste mês" />
            </label>
          )}
          <label className="flex items-center justify-between gap-3 px-4 py-3">
            <span>
              <span className="block text-body">Tem data para acabar</span>
              <span className="block text-caption text-fg-subtle">Ex.: um curso de 6 meses.</span>
            </span>
            <Switch checked={form.endMonth !== null} onChange={(on) => set({ endMonth: on ? addMonthKey(thisMonth, 5) : null })} label="Tem data para acabar" />
          </label>
          {form.endMonth !== null && (
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-body">Último mês</span>
              <Input type="month" value={form.endMonth} min={thisMonth} onChange={(e) => set({ endMonth: e.target.value || null })} className="h-10 w-44" />
            </div>
          )}
          {item && (
            <label className="flex items-center justify-between gap-3 px-4 py-3">
              <span>
                <span className="block text-body">Ativo</span>
                <span className="block text-caption text-fg-subtle">Pausado, não lança nos próximos meses.</span>
              </span>
              <Switch checked={form.active} onChange={(active) => set({ active })} label="Ativo" />
            </label>
          )}
        </div>

        {valid && (
          <p className="text-center text-small text-fg-subtle">
            {formatBRL(form.amountCents)} todo dia {form.dayOfMonth}
            {form.endMonth ? ` até ${monthLabel(form.endMonth)}` : ''}
          </p>
        )}
      </div>
    </Sheet>
  )
}
