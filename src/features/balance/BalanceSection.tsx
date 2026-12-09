import { Landmark } from 'lucide-react'
import { useState } from 'react'
import { SettingsRow } from '@/components/app/settings-row'
import { Card, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/cn'
import { formatDayMonth, todayISO } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { StartBalanceSheet } from './StartBalanceSheet'
import { useAccountBalance } from './useAccountBalance'

/** Configurações → saldo em conta (informar, ajustar ou remover). */
export function BalanceSection() {
  const today = todayISO()
  const account = useAccountBalance(today)
  const [open, setOpen] = useState(false)
  const mine = account?.mine ?? null

  return (
    <Card>
      <CardTitle>Saldo em conta</CardTitle>
      <div className="-mx-2">
        <SettingsRow
          icon={<Landmark />}
          label={mine ? 'Ajustar saldo' : 'Informar saldo da conta'}
          hint={
            mine ? (
              <>
                Hoje: <span className={cn('tabular', mine.cents < 0 && 'text-expense')}>{formatBRL(mine.cents)}</span> · contando desde {formatDayMonth(mine.start.date)}
              </>
            ) : (
              'Quanto tem na conta hoje. A partir daí o app acompanha o saldo.'
            )
          }
          onClick={() => setOpen(true)}
          disabled={!account}
        />
      </div>
      <StartBalanceSheet open={open} onClose={() => setOpen(false)} today={today} current={mine} shared={account?.shared} />
    </Card>
  )
}
