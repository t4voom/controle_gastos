import { useMemo, useState } from 'react'
import { PersonPicker } from '@/components/app/person-picker'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Sheet } from '@/components/ui/sheet'
import { PAYMENT_LABELS, PAYMENT_METHODS, type Category, type ISODate, type Transaction } from '@/domain/types'
import { addMonthKey, monthKey } from '@/lib/dates'
import { isShared, usePeople } from '@/sync/people'
import { useSheetsConfig } from '@/sync/useConfig'
import { applyFilters, defaultFilters, periodLabel, type TxFilters } from './filters'

interface FiltersSheetProps {
  open: boolean
  onClose: () => void
  filters: TxFilters
  onApply: (f: TxFilters) => void
  transactions: Transaction[]
  categories: Category[]
  categoryMap: Map<string, Category>
  today: ISODate
}

type PeriodOption = 'este' | 'passado' | '30d' | 'ano' | 'tudo' | 'custom' | 'outro'

function periodOption(f: TxFilters, today: ISODate): PeriodOption {
  if (f.period === 'mes') {
    if (f.month === monthKey(today)) return 'este'
    if (f.month === addMonthKey(monthKey(today), -1)) return 'passado'
    return 'outro'
  }
  return f.period
}

/**
 * Painel de filtros. Edita um rascunho e só aplica no botão — que já mostra
 * quantos lançamentos vão aparecer.
 */
export function FiltersSheet({ open, onClose, filters, onApply, transactions, categories, categoryMap, today }: FiltersSheetProps) {
  const [draft, setDraft] = useState(filters)
  const people = usePeople()
  const meId = useSheetsConfig()?.user?.id ?? ''
  const shared = isShared(people) && !!meId
  const set = (patch: Partial<TxFilters>) => setDraft((d) => ({ ...d, ...patch }))
  const count = useMemo(() => applyFilters(transactions, draft, categoryMap, today).length, [transactions, draft, categoryMap, today])
  const option = periodOption(draft, today)

  const pickPeriod = (o: PeriodOption) => {
    const thisMonth = monthKey(today)
    if (o === 'este') set({ period: 'mes', month: thisMonth })
    else if (o === 'passado') set({ period: 'mes', month: addMonthKey(thisMonth, -1) })
    else if (o === 'custom') set({ period: 'custom', from: draft.from ?? `${thisMonth}-01`, to: draft.to ?? today })
    else if (o !== 'outro') set({ period: o })
  }

  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

  // Categorias do tipo escolhido primeiro; as de entrada só aparecem se fizer sentido.
  const visibleCategories = categories.filter((c) => !draft.type || c.kind === draft.type || draft.categories.includes(c.id))

  const periodOptions: { value: PeriodOption; label: string }[] = [
    { value: 'este', label: 'Este mês' },
    { value: 'passado', label: 'Mês passado' },
    { value: '30d', label: 'Últimos 30 dias' },
    { value: 'ano', label: 'Este ano' },
    { value: 'tudo', label: 'Tudo' },
    { value: 'custom', label: 'Personalizado' },
  ]
  if (option === 'outro') periodOptions.unshift({ value: 'outro', label: periodLabel(draft, today) })

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filtros"
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setDraft({ ...defaultFilters(today), q: draft.q })}>
            Limpar
          </Button>
          <Button block onClick={() => onApply(draft)}>
            {count === 0 ? 'Nenhum resultado' : `Mostrar ${count} ${count === 1 ? 'lançamento' : 'lançamentos'}`}
          </Button>
        </div>
      }
    >
      <div className="space-y-6 pb-2">
        <section>
          <h3 className="mb-2.5 text-small font-medium text-fg-muted">Período</h3>
          <div className="flex flex-wrap gap-2">
            {periodOptions.map((o) => (
              <Chip key={o.value} selected={option === o.value} onClick={() => pickPeriod(o.value)}>
                {o.label}
              </Chip>
            ))}
          </div>
          {draft.period === 'custom' && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="space-y-1.5">
                <span className="text-caption text-fg-subtle">De</span>
                <Input type="date" value={draft.from ?? ''} onChange={(e) => set({ from: e.target.value || null })} />
              </label>
              <label className="space-y-1.5">
                <span className="text-caption text-fg-subtle">Até</span>
                <Input type="date" value={draft.to ?? ''} onChange={(e) => set({ to: e.target.value || null })} />
              </label>
            </div>
          )}
        </section>

        <section>
          <h3 className="mb-2.5 text-small font-medium text-fg-muted">Tipo</h3>
          <Segmented
            aria-label="Tipo"
            size="sm"
            value={draft.type ?? 'todos'}
            onChange={(v) => set({ type: v === 'todos' ? null : v })}
            options={[
              { value: 'todos', label: 'Todos' },
              { value: 'expense', label: 'Gastos' },
              { value: 'income', label: 'Entradas' },
            ]}
          />
        </section>

        {shared && (
          <section>
            <h3 className="mb-2.5 text-small font-medium text-fg-muted">Quem lançou</h3>
            <PersonPicker people={people} meId={meId} value={draft.person} onChange={(person) => set({ person })} />
          </section>
        )}

        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-small font-medium text-fg-muted">Categorias</h3>
            {draft.categories.length > 0 && (
              <button type="button" className="text-small text-accent" onClick={() => set({ categories: [] })}>
                Limpar ({draft.categories.length})
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {visibleCategories.map((c) => (
              <Chip key={c.id} selected={draft.categories.includes(c.id)} color={c.color} onClick={() => set({ categories: toggle(draft.categories, c.id) })}>
                <span aria-hidden>{c.emoji}</span>
                {c.name}
              </Chip>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-2.5 text-small font-medium text-fg-muted">Forma de pagamento</h3>
          <div className="flex flex-wrap gap-2">
            {PAYMENT_METHODS.map((p) => (
              <Chip key={p} selected={draft.payments.includes(p)} onClick={() => set({ payments: toggle(draft.payments, p) })}>
                {PAYMENT_LABELS[p]}
              </Chip>
            ))}
          </div>
        </section>
      </div>
    </Sheet>
  )
}
