/**
 * Parser da entrada rápida em linguagem natural.
 *
 * Exemplos entendidos:
 *   "25 gasolina"            → R$ 25,00 · Transporte · hoje
 *   "12,50 almoço"           → vírgula ou ponto como decimal
 *   "18 uber ontem"          → data relativa
 *   "40 mercado sexta"       → última sexta-feira
 *   "150 presente 05/12"     → data específica
 *   "+3000 salário"          → entrada
 *   "recebi 3000 salário"    → entrada
 *   "30 pizza pix"           → forma de pagamento
 *   "200 tênis 3x"           → parcelado em 3 vezes (valor total)
 *
 * Função pura: recebe "agora" e as categorias por parâmetro (fácil de testar).
 */
import { categorize, FALLBACK_CATEGORY, OUTROS_ID } from '@/domain/categories'
import type { Category, ISODate, PaymentMethod, TxType } from '@/domain/types'
import { addDays, addMonths, capitalize, diffDays, isValidISODate, parseISODate, relativeDayLabel, toISODate } from '@/lib/dates'
import { parseLooseNumber } from '@/lib/format'
import { normalize } from '@/lib/text'

export interface ParseContext {
  categories: Category[]
  now?: Date
}

export interface ParsedEntry {
  raw: string
  /** Valor TOTAL em centavos (null se não houver número). */
  amountCents: number | null
  description: string
  type: TxType
  /** true quando a pessoa indicou o tipo ("+", "recebi"...). */
  typeExplicit: boolean
  category: Category
  /** false quando caiu em "Outros" por não reconhecer. */
  categoryMatched: boolean
  matchedKeyword: string | null
  date: ISODate
  dateExplicit: boolean
  dateLabel: string
  payment: PaymentMethod | null
  /** Número de parcelas (1 = à vista). */
  installments: number
  /** Pode ser salvo? (tem valor maior que zero) */
  valid: boolean
}

type Role = 'text' | 'amount' | 'number' | 'date' | 'payment' | 'installment' | 'type' | 'currency' | 'filler'

interface Token {
  raw: string
  norm: string
  role: Role
  value?: number
  currencyMarked?: boolean
}

const INCOME_WORDS = new Set(['recebi', 'recebido', 'recebida', 'recebimento', 'ganhei', 'entrou'])
const EXPENSE_WORDS = new Set(['gastei', 'paguei', 'comprei', 'gasto', 'saida'])
const CURRENCY_WORDS = new Set(['r$', 'rs', 'reais', 'real', 'conto', 'contos', 'pila', 'pilas'])
const LINKERS = new Set(['no', 'na', 'em', 'via', 'com', 'pelo', 'pela', 'de', 'do', 'da', 'por'])
const EDGE_FILLERS = new Set(['de', 'do', 'da', 'dos', 'das', 'no', 'na', 'nos', 'nas', 'em', 'com', 'pro', 'pra', 'para', 'o', 'a', 'e', 'um', 'uma', 'por'])

const PAYMENT_WORDS: Record<string, PaymentMethod> = {
  pix: 'pix',
  credito: 'credito',
  cartao: 'credito',
  cc: 'credito',
  debito: 'debito',
  dinheiro: 'dinheiro',
  especie: 'dinheiro',
  cash: 'dinheiro',
  boleto: 'boleto',
}

const WEEKDAY_WORDS: Record<string, number> = {
  domingo: 0,
  dom: 0,
  segunda: 1,
  'segunda-feira': 1,
  seg: 1,
  terca: 2,
  'terca-feira': 2,
  ter: 2,
  quarta: 3,
  'quarta-feira': 3,
  qua: 3,
  quinta: 4,
  'quinta-feira': 4,
  qui: 4,
  sexta: 5,
  'sexta-feira': 5,
  sex: 5,
  sabado: 6,
  sab: 6,
}

const RELATIVE_DAYS: Record<string, number> = { hoje: 0, ontem: -1, anteontem: -2, amanha: 1 }

const stripPunct = (s: string) => s.replace(/^[("'“”]+|[)"'“”!?;:,.]+$/g, '')

export function parseEntry(input: string, ctx: ParseContext): ParsedEntry {
  const now = ctx.now ?? new Date()
  const today = toISODate(now)
  const raw = input

  let typeExplicit: TxType | null = null
  let date: ISODate = today
  let dateExplicit = false
  let payment: PaymentMethod | null = null
  let installments = 1

  // Separa "R$25" em "R$ 25" e "+3000" do resto.
  const prepared = input
    .trim()
    .replace(/r\$\s*/gi, 'R$ ')
    .replace(/^([+-])\s*/, (_m, sign: string) => {
      typeExplicit = sign === '+' ? 'income' : 'expense'
      return ''
    })

  const tokens: Token[] = prepared
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => ({ raw: t, norm: stripPunct(normalize(t)), role: 'text' as Role }))

  const at = (i: number) => tokens[i] as Token | undefined
  const consumeLinkerBefore = (i: number) => {
    const prev = at(i - 1)
    if (prev && prev.role === 'text' && LINKERS.has(prev.norm)) prev.role = 'filler'
  }

  // 1) Palavras de tipo, moeda, datas relativas, dias da semana, pagamento.
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.role !== 'text') continue
    const n = t.norm

    if (INCOME_WORDS.has(n) && typeExplicit === null) {
      t.role = 'type'
      typeExplicit = 'income'
      continue
    }
    if (EXPENSE_WORDS.has(n) && typeExplicit === null) {
      t.role = 'type'
      typeExplicit = 'expense'
      continue
    }
    if (CURRENCY_WORDS.has(n)) {
      t.role = 'currency'
      continue
    }
    if (n in RELATIVE_DAYS && !dateExplicit) {
      t.role = 'date'
      date = addDays(today, RELATIVE_DAYS[n])
      dateExplicit = true
      continue
    }
    if (n in WEEKDAY_WORDS && !dateExplicit) {
      t.role = 'date'
      date = lastWeekday(today, WEEKDAY_WORDS[n])
      dateExplicit = true
      const next = at(i + 1)
      if (next && (next.norm === 'feira' || next.norm === 'passada' || next.norm === 'passado')) next.role = 'filler'
      const prev = at(i - 1)
      if (prev && ['ultima', 'ultimo', 'na', 'no', 'semana'].includes(prev.norm)) {
        prev.role = 'filler'
        consumeLinkerBefore(i - 1)
      }
      continue
    }
    if (n in PAYMENT_WORDS && payment === null) {
      t.role = 'payment'
      payment = PAYMENT_WORDS[n]
      // "cartão de crédito" / "cartão de débito"
      const next = at(i + 1)
      const next2 = at(i + 2)
      if (n === 'cartao' && next?.norm === 'de' && next2 && (next2.norm === 'credito' || next2.norm === 'debito')) {
        next.role = 'filler'
        next2.role = 'payment'
        payment = PAYMENT_WORDS[next2.norm]
      } else if (n === 'cartao' && next && (next.norm === 'credito' || next.norm === 'debito')) {
        next.role = 'payment'
        payment = PAYMENT_WORDS[next.norm]
      }
      consumeLinkerBefore(i)
      continue
    }
  }

  // 2) Datas numéricas ("05/12", "05/12/2026", "dia 5").
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.role !== 'text' || dateExplicit) continue
    const explicit = parseNumericDate(t.norm, today)
    if (explicit) {
      t.role = 'date'
      date = explicit
      dateExplicit = true
      consumeLinkerBefore(i)
      continue
    }
    if (t.norm === 'dia') {
      const next = at(i + 1)
      const day = next ? Number(next.norm) : NaN
      if (next && /^\d{1,2}$/.test(next.norm) && day >= 1 && day <= 31) {
        t.role = 'date'
        next.role = 'date'
        date = lastDayOfMonthOccurrence(today, day)
        dateExplicit = true
        consumeLinkerBefore(i)
      }
    }
  }

  // 3) Parcelas ("3x", "3 x", "3 vezes", "em 3x", "parcelado em 3x", "sem juros").
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.role !== 'text') continue
    let n: number | null = null
    const compact = /^(\d{1,2})x$/.exec(t.norm)
    if (compact) {
      n = Number(compact[1])
      t.role = 'installment'
    } else if (/^\d{1,2}$/.test(t.norm)) {
      const next = at(i + 1)
      if (next && (next.norm === 'x' || next.norm === 'vezes' || next.norm === 'parcelas')) {
        n = Number(t.norm)
        t.role = 'installment'
        next.role = 'installment'
      }
    }
    if (n === null) continue
    installments = clamp(n, 1, 48)
    const prev = at(i - 1)
    if (prev && prev.norm === 'em') {
      prev.role = 'filler'
      const prev2 = at(i - 2)
      if (prev2 && /^parcelad[oa]s?$/.test(prev2.norm)) prev2.role = 'filler'
    } else if (prev && /^parcelad[oa]s?$/.test(prev.norm)) {
      prev.role = 'filler'
    }
    const after = tokens.slice(i + 1).find((x) => x.role === 'text')
    const afterIdx = after ? tokens.indexOf(after) : -1
    if (after && after.norm === 'sem' && at(afterIdx + 1)?.norm === 'juros') {
      after.role = 'filler'
      at(afterIdx + 1)!.role = 'filler'
    }
  }

  // 4) Números candidatos a valor.
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.role !== 'text') continue
    const value = parseAmountToken(t.norm)
    if (value === null) continue
    t.role = 'number'
    t.value = value
    const prev = at(i - 1)
    const next = at(i + 1)
    t.currencyMarked = prev?.role === 'currency' || next?.role === 'currency'
  }

  const numbers = tokens.filter((t) => t.role === 'number')
  let amountToken: Token | undefined
  if (numbers.length) {
    const marked = numbers.filter((t) => t.currencyMarked)
    const pool = marked.length ? marked : numbers
    amountToken = pool.reduce((best, t) => ((t.value ?? 0) > (best.value ?? 0) ? t : best))
    amountToken.role = 'amount'
  }
  // Os demais números voltam a ser texto ("2 pizzas 50" → descrição "2 pizzas").
  for (const t of numbers) if (t !== amountToken) t.role = 'text'

  // 5) Descrição = o que sobrou, sem conectores nas pontas.
  const textTokens = tokens.filter((t) => t.role === 'text')
  while (textTokens.length && EDGE_FILLERS.has(textTokens[0].norm)) textTokens.shift()
  while (textTokens.length && EDGE_FILLERS.has(textTokens[textTokens.length - 1].norm)) textTokens.pop()
  const description = capitalize(
    textTokens
      .map((t) => stripPunct(t.raw))
      .filter(Boolean)
      .join(' '),
  )

  // 6) Categoria e tipo.
  const match = description ? categorize(description, ctx.categories) : null
  const outros = ctx.categories.find((c) => c.id === OUTROS_ID && !c.deleted) ?? FALLBACK_CATEGORY
  const category = match?.category ?? outros
  const type: TxType = typeExplicit ?? (match?.category.kind === 'income' ? 'income' : 'expense')

  const amountCents = amountToken?.value !== undefined ? Math.round(amountToken.value * 100) : null

  return {
    raw,
    amountCents,
    description,
    type,
    typeExplicit: typeExplicit !== null,
    category,
    categoryMatched: Boolean(match),
    matchedKeyword: match?.keyword ?? null,
    date,
    dateExplicit,
    dateLabel: relativeDayLabel(date, today),
    payment,
    installments: type === 'income' ? 1 : installments,
    valid: amountCents !== null && amountCents > 0,
  }
}

/** Valor: "25", "12,50", "1.234,56", "3k", "1,5k". */
function parseAmountToken(norm: string): number | null {
  const m = /^(\d[\d.,]*?)(k|mil)?$/.exec(norm)
  if (!m) return null
  const base = parseLooseNumber(m[1])
  if (base === null) return null
  const value = m[2] ? base * 1000 : base
  return value > 0 && value < 100_000_000 ? value : null
}

/** "05/12" · "05/12/26" · "05/12/2026" · "5-12". */
function parseNumericDate(norm: string, today: ISODate): ISODate | null {
  const m = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/.exec(norm)
  if (!m) return null
  const day = Number(m[1])
  const month = Number(m[2])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const currentYear = Number(today.slice(0, 4))
  let year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : currentYear
  let iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  if (!isValidISODate(iso)) return null
  // Sem ano e muito no futuro? Provavelmente é do ano passado (ex.: "28/12" digitado em janeiro).
  if (!m[3] && diffDays(today, iso) > 60) {
    year -= 1
    iso = `${year}${iso.slice(4)}`
    if (!isValidISODate(iso)) return null
  }
  return iso
}

/** Última ocorrência do dia da semana ANTES de hoje (1 a 7 dias atrás). */
function lastWeekday(today: ISODate, weekday: number): ISODate {
  const current = parseISODate(today).getDay()
  const back = (current - weekday + 7) % 7 || 7
  return addDays(today, -back)
}

/** "dia 5": o dia 5 mais recente (este mês, ou o anterior se ainda não chegou). */
function lastDayOfMonthOccurrence(today: ISODate, day: number): ISODate {
  const thisMonth = addMonths(`${today.slice(0, 7)}-01`, 0, day)
  if (thisMonth <= today && Number(thisMonth.slice(8)) === day) return thisMonth
  return addMonths(`${today.slice(0, 7)}-01`, -1, day)
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}
