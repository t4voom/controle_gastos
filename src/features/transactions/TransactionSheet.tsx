import { CalendarDays, Minus, Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { CategoryPicker } from '@/components/app/category-picker'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Field, Input, inputClass, Textarea } from '@/components/ui/input'
import { MoneyInput } from '@/components/ui/money-input'
import { Segmented } from '@/components/ui/segmented'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { useCategories } from '@/db/hooks'
import { createTransactions, installmentGroupIds, updateTransaction } from '@/db/mutations'
import { OUTROS_ID } from '@/domain/categories'
import { makeDrafts, splitAmount } from '@/domain/installments'
import { PAYMENT_LABELS, PAYMENT_METHODS, type PaymentMethod, type Transaction, type TxType } from '@/domain/types'
import { addDays, todayISO } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { uuid } from '@/lib/id'
import { cn } from '@/lib/cn'
import { deleteWithUndo, undoCreate } from './actions'

export interface TransactionPrefill {
  type?: TxType
  amountCents?: number
  description?: string
  categoryId?: string
  date?: string
}

interface FormState {
  type: TxType
  amountCents: number
  description: string
  categoryId: string
  date: string
  payment: PaymentMethod | null
  installments: number
  note: string
}

function initialState(tx: Transaction | null, prefill?: TransactionPrefill): FormState {
  if (tx) {
    return {
      type: tx.type,
      amountCents: tx.amountCents,
      description: tx.description,
      categoryId: tx.categoryId,
      date: tx.date,
      payment: tx.payment,
      installments: 1,
      note: tx.note,
    }
  }
  return {
    type: prefill?.type ?? 'expense',
    amountCents: prefill?.amountCents ?? 0,
    description: prefill?.description ?? '',
    categoryId: prefill?.categoryId ?? OUTROS_ID,
    date: prefill?.date ?? todayISO(),
    payment: null,
    installments: 1,
    note: '',
  }
}

interface TransactionSheetProps {
  open: boolean
  onClose: () => void
  tx: Transaction | null
  prefill?: TransactionPrefill
}

/** Formulário completo de lançamento (criar e editar) num bottom sheet. */
export function TransactionSheet({ open, onClose, tx, prefill }: TransactionSheetProps) {
  const categories = useCategories()
  const [form, setForm] = useState<FormState>(() => initialState(tx, prefill))
  const [confirmGroup, setConfirmGroup] = useState(false)
  const [saving, setSaving] = useState(false)
  const amountRef = useRef<HTMLInputElement>(null)
  const isEdit = Boolean(tx)

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }))
  const valid = form.amountCents > 0
  const category = categories?.find((c) => c.id === form.categoryId)

  const save = async () => {
    if (!valid || saving) return
    setSaving(true)
    try {
      const description = form.description.trim() || category?.name || 'Lançamento'
      if (tx) {
        await updateTransaction(tx.id, {
          type: form.type,
          amountCents: form.amountCents,
          description,
          categoryId: form.categoryId,
          date: form.date,
          payment: form.payment,
          note: form.note,
        })
        toast({ title: 'Lançamento atualizado' })
      } else {
        const drafts = makeDrafts({ ...form, description }, uuid)
        const created = await createTransactions(drafts)
        toast({
          title: drafts.length > 1 ? `${drafts.length} parcelas criadas` : 'Lançamento salvo',
          action: { label: 'Desfazer', onClick: () => void undoCreate(created.map((t) => t.id)) },
        })
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const remove = async (all: boolean) => {
    if (!tx) return
    const ids = all ? await installmentGroupIds(tx) : [tx.id]
    onClose()
    await deleteWithUndo(ids, all ? `${ids.length} parcelas excluídas` : undefined)
  }

  const perInstallment = form.installments > 1 ? splitAmount(form.amountCents, form.installments)[0] : 0

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isEdit ? 'Editar lançamento' : 'Novo lançamento'}
      description={tx?.installmentTotal ? `Parcela ${tx.installmentIndex} de ${tx.installmentTotal}` : undefined}
      footer={
        confirmGroup ? (
          <div className="space-y-2">
            <p className="text-center text-small text-fg-muted">Esta compra foi parcelada. Excluir…</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="danger-soft" size="lg" onClick={() => remove(false)}>
                Só esta
              </Button>
              <Button variant="danger" size="lg" onClick={() => remove(true)}>
                Todas
              </Button>
            </div>
            <Button variant="ghost" block onClick={() => setConfirmGroup(false)}>
              Cancelar
            </Button>
          </div>
        ) : (
          <div className="flex gap-2">
            {isEdit && (
              <Button
                variant="danger-soft"
                size="icon"
                className="size-14"
                aria-label="Excluir lançamento"
                onClick={() => (tx?.groupId ? setConfirmGroup(true) : remove(false))}
              >
                <Trash2 />
              </Button>
            )}
            <Button size="lg" block disabled={!valid || saving} onClick={save}>
              {isEdit ? 'Salvar alterações' : form.installments > 1 ? `Salvar ${form.installments} parcelas` : 'Salvar'}
            </Button>
          </div>
        )
      }
    >
      <form
        className="space-y-5 pt-2"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Segmented
          aria-label="Tipo"
          value={form.type}
          onChange={(v) => set('type', v)}
          options={[
            { value: 'expense', label: 'Gasto' },
            { value: 'income', label: 'Entrada' },
          ]}
        />

        <MoneyInput
          ref={amountRef}
          size="xl"
          tone={form.type}
          valueCents={form.amountCents}
          onChangeCents={(c) => set('amountCents', c)}
          autoFocus={!isEdit}
          aria-label="Valor"
        />

        <Field label="Descrição">
          {(id) => (
            <Input
              id={id}
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
              placeholder={category?.name ?? 'Ex.: Mercado'}
              autoComplete="off"
              enterKeyHint="done"
            />
          )}
        </Field>

        <div className="space-y-2">
          <p className="text-small font-medium text-fg-muted">Categoria</p>
          {categories ? (
            <CategoryPicker categories={categories} value={form.categoryId} onChange={(id) => set('categoryId', id)} kind={form.type} />
          ) : null}
        </div>

        <div className="space-y-2">
          <p className="text-small font-medium text-fg-muted">Data</p>
          <div className="flex gap-2">
            <Chip selected={form.date === todayISO()} onClick={() => set('date', todayISO())}>
              Hoje
            </Chip>
            <Chip selected={form.date === addDays(todayISO(), -1)} onClick={() => set('date', addDays(todayISO(), -1))}>
              Ontem
            </Chip>
            <label className={cn(inputClass, 'relative flex h-9 flex-1 items-center gap-2 rounded-full px-3.5')}>
              <CalendarDays className="size-4 shrink-0 text-fg-subtle" />
              <input
                type="date"
                aria-label="Escolher data"
                value={form.date}
                onChange={(e) => e.target.value && set('date', e.target.value)}
                className="tabular w-full min-w-0 bg-transparent text-small outline-none"
              />
            </label>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-small font-medium text-fg-muted">Forma de pagamento</p>
          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
            {PAYMENT_METHODS.map((p) => (
              <Chip key={p} selected={form.payment === p} onClick={() => set('payment', form.payment === p ? null : p)}>
                {PAYMENT_LABELS[p]}
              </Chip>
            ))}
          </div>
        </div>

        {!isEdit && form.type === 'expense' && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3">
            <div>
              <p className="text-small font-medium">Parcelas</p>
              <p className="tabular text-small text-fg-subtle">
                {form.installments > 1 ? `${form.installments}x de ${formatBRL(perInstallment)}` : 'À vista'}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="secondary"
                size="icon-sm"
                aria-label="Menos parcelas"
                disabled={form.installments <= 1}
                onClick={() => set('installments', Math.max(1, form.installments - 1))}
              >
                <Minus />
              </Button>
              <span className="tabular w-8 text-center text-body font-semibold">{form.installments}x</span>
              <Button
                variant="secondary"
                size="icon-sm"
                aria-label="Mais parcelas"
                disabled={form.installments >= 48}
                onClick={() => set('installments', Math.min(48, form.installments + 1))}
              >
                <Plus />
              </Button>
            </div>
          </div>
        )}

        <Field label="Observação">
          {(id) => <Textarea id={id} rows={2} value={form.note} onChange={(e) => set('note', e.target.value)} placeholder="Opcional" />}
        </Field>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
