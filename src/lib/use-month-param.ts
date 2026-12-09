import { useSearchParams } from 'react-router'
import type { MonthKey } from '@/domain/types'
import { monthKey } from './dates'

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

export function parseMonthParam(raw: string | null, today: string): MonthKey {
  return raw && MONTH_RE.test(raw) ? raw : monthKey(today)
}

/**
 * Mês exibido numa tela, guardado em ?mes=AAAA-MM (o mês atual não aparece
 * na URL). Voltar/recarregar mantém o mês escolhido.
 */
export function useMonthParam(today: string): [MonthKey, (month: MonthKey) => void] {
  const [params, setParams] = useSearchParams()
  const month = parseMonthParam(params.get('mes'), today)
  const setMonth = (m: MonthKey) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (m === monthKey(today)) next.delete('mes')
        else next.set('mes', m)
        return next
      },
      { replace: true },
    )
  return [month, setMonth]
}
