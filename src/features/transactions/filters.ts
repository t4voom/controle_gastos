/**
 * Filtros da lista de lançamentos. Ficam na URL (?q=&periodo=&cat=...),
 * então dá para voltar, recarregar e linkar de outras telas (ex.: o Resumo
 * abre "Alimentação em novembro").
 */
import { resolveCategory } from '@/domain/categories'
import { PAYMENT_LABELS, PAYMENT_METHODS, type Category, type ISODate, type MonthKey, type PaymentMethod, type Transaction, type TxType } from '@/domain/types'
import { addDays, addMonthKey, capitalize, formatDateBR, isValidISODate, monthKey, monthLabel, monthRange } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { normalize } from '@/lib/text'

export type Period = 'mes' | '30d' | 'ano' | 'tudo' | 'custom'

export interface TxFilters {
  q: string
  period: Period
  /** Mês exibido quando `period === 'mes'`. */
  month: MonthKey
  from: ISODate | null
  to: ISODate | null
  categories: string[]
  payments: PaymentMethod[]
  type: TxType | null
  /** Só os lançamentos desta pessoa (id da conta). */
  person: string | null
}

const PERIODS: Period[] = ['mes', '30d', 'ano', 'tudo', 'custom']

export function defaultFilters(today: ISODate): TxFilters {
  return { q: '', period: 'mes', month: monthKey(today), from: null, to: null, categories: [], payments: [], type: null, person: null }
}

const list = (v: string | null) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : [])

export function filtersFromParams(params: URLSearchParams, today: ISODate): TxFilters {
  const base = defaultFilters(today)
  const period = params.get('periodo') as Period | null
  const month = params.get('mes')
  const from = params.get('de')
  const to = params.get('ate')
  const type = params.get('tipo')
  return {
    q: params.get('q') ?? '',
    period: period && PERIODS.includes(period) ? period : base.period,
    month: month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : base.month,
    from: isValidISODate(from) ? from : null,
    to: isValidISODate(to) ? to : null,
    categories: list(params.get('cat')),
    payments: list(params.get('pag')).filter((p): p is PaymentMethod => (PAYMENT_METHODS as readonly string[]).includes(p)),
    type: type === 'expense' || type === 'income' ? type : null,
    person: params.get('quem')?.trim() || null,
  }
}

/** Só grava na URL o que difere do padrão, para links curtos. */
export function filtersToParams(f: TxFilters, today: ISODate): URLSearchParams {
  const p = new URLSearchParams()
  if (f.q.trim()) p.set('q', f.q)
  if (f.period !== 'mes') p.set('periodo', f.period)
  if (f.period === 'mes' && f.month !== monthKey(today)) p.set('mes', f.month)
  if (f.period === 'custom') {
    if (f.from) p.set('de', f.from)
    if (f.to) p.set('ate', f.to)
  }
  if (f.categories.length) p.set('cat', f.categories.join(','))
  if (f.payments.length) p.set('pag', f.payments.join(','))
  if (f.type) p.set('tipo', f.type)
  if (f.person) p.set('quem', f.person)
  return p
}

/** Intervalo de datas (inclusivo) do período escolhido. */
export function periodRange(f: TxFilters, today: ISODate): { start: ISODate; end: ISODate } {
  switch (f.period) {
    case 'mes': {
      const r = monthRange(f.month)
      return { start: r.start, end: r.end }
    }
    case '30d':
      return { start: addDays(today, -29), end: today }
    case 'ano':
      return { start: `${today.slice(0, 4)}-01-01`, end: `${today.slice(0, 4)}-12-31` }
    case 'custom': {
      const start = f.from ?? '0000-01-01'
      const end = f.to ?? '9999-12-31'
      return start <= end ? { start, end } : { start: end, end: start }
    }
    case 'tudo':
      return { start: '0000-01-01', end: '9999-12-31' }
  }
}

export function periodLabel(f: TxFilters, today: ISODate): string {
  switch (f.period) {
    case 'mes':
      if (f.month === monthKey(today)) return 'Este mês'
      if (f.month === addMonthKey(monthKey(today), -1)) return 'Mês passado'
      return capitalize(monthLabel(f.month, { withYear: f.month.slice(0, 4) !== today.slice(0, 4) }))
    case '30d':
      return 'Últimos 30 dias'
    case 'ano':
      return 'Este ano'
    case 'tudo':
      return 'Todo o período'
    case 'custom':
      if (f.from && f.to) return `${formatDateBR(f.from)} – ${formatDateBR(f.to)}`
      if (f.from) return `Desde ${formatDateBR(f.from)}`
      if (f.to) return `Até ${formatDateBR(f.to)}`
      return 'Personalizado'
  }
}

/** Quantos filtros além da busca e do período padrão estão ligados (para o selo do botão). */
export function activeFilterCount(f: TxFilters, today: ISODate): number {
  let n = 0
  if (f.period !== 'mes' || f.month !== monthKey(today)) n++
  if (f.categories.length) n++
  if (f.payments.length) n++
  if (f.type) n++
  if (f.person) n++
  return n
}

/** Texto onde a busca procura: descrição, observação, categoria, pagamento e valor. */
function haystack(t: Transaction, category: Category): string {
  return normalize(
    [
      t.description,
      t.note,
      category.name,
      t.payment ? PAYMENT_LABELS[t.payment] : '',
      formatBRL(t.amountCents, { noSymbol: true }),
      // "25" acha R$ 25,00; "1234" acha R$ 1.234,00.
      formatBRL(t.amountCents, { noSymbol: true }).replace(/\./g, ''),
    ].join(' '),
  )
}

export function applyFilters(txs: Transaction[], f: TxFilters, categories: Map<string, Category>, today: ISODate): Transaction[] {
  const { start, end } = periodRange(f, today)
  // "12.50" também acha R$ 12,50.
  const tokens = normalize(f.q)
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => (/^\d+\.\d{1,2}$/.test(tok) ? tok.replace('.', ',') : tok))
  const cats = new Set(f.categories)
  const pays = new Set<string>(f.payments)
  return txs.filter((t) => {
    if (t.deleted) return false
    if (t.date < start || t.date > end) return false
    if (f.type && t.type !== f.type) return false
    if (f.person && t.authorId !== f.person) return false
    const category = resolveCategory(categories, t.categoryId)
    if (cats.size && !cats.has(category.id)) return false
    if (pays.size && !(t.payment && pays.has(t.payment))) return false
    if (tokens.length) {
      const h = haystack(t, category)
      if (!tokens.every((tok) => h.includes(tok))) return false
    }
    return true
  })
}
