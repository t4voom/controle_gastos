import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from '@/db/schema'
import { balancesByPerson, parseStartBalance, startBalanceOwner, type PersonBalance, type PersonStart } from '@/domain/balance'
import type { ISODate } from '@/domain/types'
import { isShared, usePeople } from '@/sync/people'
import { useSheetsConfig } from '@/sync/useConfig'

export interface AccountBalance {
  /** Saldo de quem usa o aparelho (null: ainda não informou). */
  mine: PersonBalance | null
  /** Todos que informaram, quem usa o aparelho primeiro. */
  all: PersonBalance[]
  /** Soma de todos (só faz sentido com mais de uma pessoa). */
  total: number
  /** Planilha com mais de uma pessoa. */
  shared: boolean
}

/** Saldo em conta ao vivo. `undefined` enquanto carrega. */
export function useAccountBalance(today: ISODate): AccountBalance | undefined {
  const config = useSheetsConfig()
  const people = usePeople()
  const me = config?.user?.id ?? ''

  const data = useLiveQuery(async () => {
    const starts: PersonStart[] = []
    for (const s of await db.settings.toArray()) {
      const userId = startBalanceOwner(s.id)
      const start = s.deleted || userId === null ? null : parseStartBalance(s.value)
      if (start && userId !== null) starts.push({ userId, start })
    }
    if (starts.length === 0) return { starts, txs: [] }
    const from = starts.reduce((min, s) => (s.start.date < min ? s.start.date : min), starts[0].start.date)
    const txs = await db.transactions.where('date').between(from, today, true, true).toArray()
    return { starts, txs }
  }, [today])

  return useMemo(() => {
    if (!data) return undefined
    const active = new Set(people.filter((p) => !p.removed).map((p) => p.id))
    const all = balancesByPerson(data.starts, data.txs, today, me, active)
    const mine = all.find((p) => p.userId === me) ?? null
    return { mine, all, total: all.reduce((acc, p) => acc + p.cents, 0), shared: !!me && isShared(people) }
  }, [data, people, me, today])
}
