import { Sparkles, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { CategoryAvatar } from '@/components/app/category-avatar'
import { CategoryPicker } from '@/components/app/category-picker'
import { Button } from '@/components/ui/button'
import { MoneyInput } from '@/components/ui/money-input'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { setBudget, setSetting } from '@/db/mutations'
import { roundBudget } from '@/domain/stats'
import type { Category } from '@/domain/types'
import { formatBRL } from '@/lib/format'
import { TOTAL_BUDGET_KEY } from './keys'

export type BudgetTarget = { kind: 'total' } | { kind: 'category'; categoryId: string | null }

interface BudgetSheetProps {
  open: boolean
  onClose: () => void
  target: BudgetTarget
  categories: Category[]
  /** Limites atuais por categoria (para editar o que já existe). */
  limits: Map<string, number>
  totalLimit: number
  /** Gasto no mês por categoria e total. */
  spent: Map<string, number>
  spentTotal: number
  /** Média dos últimos 3 meses por categoria e total (sugestão). */
  average: Map<string, number>
  averageTotal: number
}

/** Define ou remove um limite mensal (geral ou de uma categoria). */
export function BudgetSheet({ open, onClose, target, categories, limits, totalLimit, spent, spentTotal, average, averageTotal }: BudgetSheetProps) {
  const isTotal = target.kind === 'total'
  const [categoryId, setCategoryId] = useState<string | null>(target.kind === 'category' ? target.categoryId : null)
  const existing = isTotal ? totalLimit : categoryId ? (limits.get(categoryId) ?? 0) : 0
  const [amount, setAmount] = useState(existing)
  const [saving, setSaving] = useState(false)
  const expenseCategories = categories.filter((c) => c.kind === 'expense')
  const category = categoryId ? categories.find((c) => c.id === categoryId) : undefined
  const pickingCategory = !isTotal && target.categoryId === null

  const avg = isTotal ? averageTotal : categoryId ? (average.get(categoryId) ?? 0) : 0
  const monthSpent = isTotal ? spentTotal : categoryId ? (spent.get(categoryId) ?? 0) : 0
  const suggestion = roundBudget(Math.max(avg, monthSpent))

  const choose = (id: string) => {
    setCategoryId(id)
    // Ao trocar de categoria, mostra o limite que ela já tem (se tiver).
    setAmount(limits.get(id) ?? 0)
  }

  const save = async (cents: number | null) => {
    if (!isTotal && !categoryId) return
    setSaving(true)
    try {
      if (isTotal) await setSetting(TOTAL_BUDGET_KEY, String(cents ?? 0))
      else await setBudget(categoryId!, cents)
      toast({
        title: cents ? 'Orçamento salvo' : 'Orçamento removido',
        description: cents ? `${isTotal ? 'Geral' : `${category?.emoji} ${category?.name}`}: ${formatBRL(cents)} por mês` : undefined,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isTotal ? 'Orçamento geral do mês' : existing ? 'Editar orçamento' : 'Novo orçamento'}
      description={isTotal ? 'Um teto para todos os gastos do mês, somados.' : 'Limite mensal de gastos para uma categoria.'}
      footer={
        <div className="flex gap-2">
          {existing > 0 && (
            <Button variant="danger-soft" size="icon" aria-label="Remover orçamento" disabled={saving} onClick={() => save(null)}>
              <Trash2 />
            </Button>
          )}
          <Button block disabled={saving || amount <= 0 || (!isTotal && !categoryId)} onClick={() => save(amount)}>
            Salvar
          </Button>
        </div>
      }
    >
      <div className="space-y-5 pb-2">
        {pickingCategory ? (
          <CategoryPicker categories={expenseCategories} value={categoryId ?? ''} onChange={choose} kind="expense" />
        ) : (
          category && (
            <div className="flex items-center gap-3">
              <CategoryAvatar category={category} />
              <p className="text-body font-medium">{category.name}</p>
            </div>
          )
        )}

        {(isTotal || categoryId) && (
          <div className="space-y-3">
            <MoneyInput valueCents={amount} onChangeCents={setAmount} size="xl" autoFocus={!pickingCategory} aria-label="Limite mensal" />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-fg-subtle">
              <span>
                Neste mês: <span className="tabular text-fg-muted">{formatBRL(monthSpent)}</span>
              </span>
              {avg > 0 && (
                <span>
                  Média 3 meses: <span className="tabular text-fg-muted">{formatBRL(avg)}</span>
                </span>
              )}
            </div>
            {suggestion > 0 && suggestion !== amount && (
              <Button variant="accent-soft" size="sm" onClick={() => setAmount(suggestion)}>
                <Sparkles /> Usar {formatBRL(suggestion, { hideZeroCents: true })}
              </Button>
            )}
          </div>
        )}
      </div>
    </Sheet>
  )
}
