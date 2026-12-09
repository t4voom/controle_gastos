import { CalendarDays, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { inputClass } from '@/components/ui/input'
import { MoneyInput } from '@/components/ui/money-input'
import { Sheet } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { toast } from '@/components/ui/toast'
import { deleteStartBalance, saveStartBalance } from '@/db/mutations'
import { makeStartBalance, type PersonBalance } from '@/domain/balance'
import type { ISODate } from '@/domain/types'
import { cn } from '@/lib/cn'
import { addDays, formatDateBR, formatDayMonth } from '@/lib/dates'
import { formatBRL } from '@/lib/format'

interface StartBalanceSheetProps {
  open: boolean
  onClose: () => void
  today: ISODate
  /** Saldo atual de quem usa o aparelho (null: ainda não informou). */
  current: PersonBalance | null
  /** Planilha com mais de uma pessoa. */
  shared?: boolean
}

/** Informa (ou ajusta) quanto há na conta: o ponto de partida do saldo. */
export function StartBalanceSheet({ open, onClose, today, current, shared }: StartBalanceSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={current ? 'Ajustar saldo' : 'Quanto tem na sua conta?'}
      description={
        current
          ? 'O app do banco mostra outro valor? Digite o valor do banco e o saldo passa a partir dele.'
          : `Esse é o ponto de partida. Daqui pra frente o app soma as entradas e desconta os gastos${shared ? ' que você lançar (cada pessoa informa o próprio saldo)' : ''}.`
      }
    >
      {/* Remonta a cada abertura: começa sempre do saldo atual. */}
      {open && <StartBalanceForm today={today} current={current} onDone={onClose} />}
    </Sheet>
  )
}

function StartBalanceForm({ today, current, onDone }: { today: ISODate; current: PersonBalance | null; onDone: () => void }) {
  const [amount, setAmount] = useState(Math.abs(current?.cents ?? 0))
  const [negative, setNegative] = useState((current?.cents ?? 0) < 0)
  const [date, setDate] = useState(today)
  const [busy, setBusy] = useState(false)
  const value = negative ? -amount : amount
  const isToday = date === today

  const save = async () => {
    setBusy(true)
    try {
      await saveStartBalance(makeStartBalance(value, date, today))
      toast({ title: current ? 'Saldo ajustado' : 'Saldo salvo', description: `${formatBRL(value)} na conta${isToday ? '' : ` em ${formatDayMonth(date)}`}.` })
      onDone()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await deleteStartBalance()
      toast({ title: 'Saldo removido', description: 'O Início volta a mostrar só o saldo do mês.' })
      onDone()
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="space-y-5 pb-2"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      {current && (
        <p className="text-small text-fg-subtle">
          Pelas contas do app: <span className={cn('tabular font-medium text-fg-muted', current.cents < 0 && 'text-expense')}>{formatBRL(current.cents)}</span>
        </p>
      )}

      <div className="space-y-2">
        <p className="text-small font-medium text-fg-muted">Saldo de</p>
        <div className="flex gap-2">
          <Chip selected={isToday} onClick={() => setDate(today)}>
            Hoje
          </Chip>
          <label className={cn(inputClass, 'relative flex h-9 flex-1 items-center gap-2 rounded-full px-3.5')}>
            <CalendarDays className="size-4 shrink-0 text-fg-subtle" />
            <input
              type="date"
              aria-label="Escolher o dia do saldo"
              value={date}
              max={today}
              onChange={(e) => e.target.value && setDate(e.target.value > today ? today : e.target.value)}
              className="tabular w-full min-w-0 bg-transparent text-small outline-none"
            />
          </label>
        </div>
      </div>

      <div className="space-y-3">
        <MoneyInput valueCents={amount} onChangeCents={setAmount} size="xl" tone={negative ? 'negative' : undefined} autoFocus aria-label="Saldo da conta" />
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-body font-medium">Está no negativo</span>
            <span className="block text-small text-fg-subtle">Cheque especial ou conta no vermelho</span>
          </span>
          <Switch checked={negative} onChange={setNegative} label="Saldo negativo" />
        </label>
      </div>

      <div className="space-y-1.5 rounded-lg bg-surface p-3 text-small text-fg-muted">
        <p>
          {isToday
            ? 'Use o valor que o app do banco mostra agora. O que você lançar a partir de agora entra na conta.'
            : `Use o saldo do fim do dia ${formatDateBR(date)}. Os lançamentos a partir de ${formatDayMonth(addDays(date, 1))} entram na conta.`}
        </p>
        <p className="text-fg-subtle">Compras no crédito também descontam do saldo, como se o dinheiro já estivesse separado para a fatura.</p>
      </div>

      <div className="flex gap-2">
        {current && (
          <Button variant="danger-soft" size="icon" aria-label="Remover saldo" disabled={busy} onClick={() => void remove()}>
            <Trash2 />
          </Button>
        )}
        <Button type="submit" block disabled={busy}>
          {current ? 'Ajustar saldo' : 'Salvar saldo'}
        </Button>
      </div>
    </form>
  )
}
