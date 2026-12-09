import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import { accountBalance, parseStartBalance, START_BALANCE_KEY, type StartBalance } from '@/domain/balance'
import type { ISODate } from '@/domain/types'

export interface AccountBalance {
  start: StartBalance
  /** Saldo de hoje, em centavos. */
  cents: number
}

/** Saldo em conta ao vivo. `undefined` enquanto carrega; `null` se ainda não foi informado. */
export function useAccountBalance(today: ISODate): AccountBalance | null | undefined {
  return useLiveQuery(async () => {
    const setting = await db.settings.get(START_BALANCE_KEY)
    const start = setting && !setting.deleted ? parseStartBalance(setting.value) : null
    if (!start) return null
    const txs = await db.transactions.where('date').between(start.date, today, true, true).toArray()
    return { start, cents: accountBalance(txs, start, today) }
  }, [today])
}
