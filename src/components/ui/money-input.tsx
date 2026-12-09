import { forwardRef } from 'react'
import { cn } from '@/lib/cn'
import { formatBRL } from '@/lib/format'

interface MoneyInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'size'> {
  valueCents: number
  onChangeCents: (cents: number) => void
  size?: 'md' | 'xl'
  tone?: 'expense' | 'income' | 'negative'
}

/**
 * Campo de valor no estilo app de banco: os dígitos entram pela direita
 * (digitar 2550 mostra 25,50). Sempre em reais, sem ambiguidade de vírgula.
 */
export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(function MoneyInput(
  { valueCents, onChangeCents, size = 'md', tone, className, ...props },
  ref,
) {
  const display = formatBRL(valueCents, { noSymbol: true })
  return (
    <div
      className={cn(
        'flex items-baseline gap-2 rounded-lg border border-line bg-surface px-4 transition-[border-color,box-shadow] focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-accent/15',
        size === 'xl' ? 'py-3' : 'h-12 items-center',
        className,
      )}
    >
      <span className={cn('font-medium text-fg-subtle', size === 'xl' ? 'text-h2' : 'text-body')}>R$</span>
      <input
        ref={ref}
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="done"
        value={display}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 11)
          onChangeCents(Number(digits || '0'))
        }}
        onFocus={(e) => {
          const el = e.currentTarget
          requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length))
        }}
        className={cn(
          'tabular w-full min-w-0 bg-transparent font-semibold tracking-tight outline-none',
          size === 'xl' ? 'text-[2.25rem] leading-tight' : 'text-body',
          tone === 'income' && 'text-income',
          tone === 'negative' && 'text-expense',
        )}
        {...props}
      />
    </div>
  )
})
