/**
 * Formatação de valores em reais. Implementado à mão (em vez de Intl) para
 * ter saída idêntica em todos os navegadores: "R$ 1.234,56".
 * Os valores circulam no app sempre em CENTAVOS (inteiros).
 */

const NBSP = ' '

function groupThousands(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

export interface FormatBRLOptions {
  /** Mostra "+" para positivos e "−" para negativos. */
  signed?: boolean
  /** Omite ",00" quando o valor é inteiro. */
  hideZeroCents?: boolean
  /** Sem o "R$". */
  noSymbol?: boolean
}

/** 123456 → "R$ 1.234,56" */
export function formatBRL(cents: number, opts: FormatBRLOptions = {}): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0
  const negative = safe < 0
  const abs = Math.abs(safe)
  const int = Math.floor(abs / 100)
  const dec = String(abs % 100).padStart(2, '0')
  let body = groupThousands(String(int))
  if (!(opts.hideZeroCents && dec === '00')) body += `,${dec}`
  const symbol = opts.noSymbol ? '' : `R$${NBSP}`
  const sign = negative ? '−' : opts.signed && safe > 0 ? '+' : ''
  return `${sign}${symbol}${body}`
}

/** Versão curta para eixos de gráfico: 123456 → "R$ 1,2 mil". */
export function formatBRLCompact(cents: number): string {
  const reais = Math.abs(cents) / 100
  const sign = cents < 0 ? '−' : ''
  if (reais >= 1_000_000) return `${sign}R$${NBSP}${trimDecimal(reais / 1_000_000)}${NBSP}mi`
  if (reais >= 1_000) return `${sign}R$${NBSP}${trimDecimal(reais / 1_000)}${NBSP}mil`
  return `${sign}R$${NBSP}${Math.round(reais)}`
}

function trimDecimal(n: number): string {
  const fixed = n >= 100 ? String(Math.round(n)) : n.toFixed(1)
  return fixed.replace(/\.0$/, '').replace('.', ',')
}

/** 0.1234 → "12%"  ·  com sinal: "+12%" */
export function formatPercent(ratio: number, opts: { signed?: boolean; decimals?: number } = {}): string {
  if (!Number.isFinite(ratio)) return '—'
  const value = ratio * 100
  const decimals = opts.decimals ?? (Math.abs(value) < 10 && value !== 0 ? 1 : 0)
  const text = Math.abs(value).toFixed(decimals).replace(/\.0$/, '').replace('.', ',')
  const sign = value < 0 ? '−' : opts.signed && value > 0 ? '+' : ''
  return `${sign}${text}%`
}

/**
 * Converte o que a pessoa digitou num campo de valor para centavos.
 * Aceita "1.234,56", "1234.56", "12,5", "R$ 30", "30". Retorna null se inválido.
 */
export function parseMoneyInput(raw: string): number | null {
  const cleaned = raw.replace(/r\$|\s/gi, '').replace(/^\+/, '')
  if (!cleaned) return null
  const value = parseLooseNumber(cleaned)
  if (value === null || value < 0) return null
  return Math.round(value * 100)
}

/**
 * Interpreta números no formato brasileiro ou americano.
 * - Se houver "." e ",", o último separador é o decimal.
 * - Um único separador seguido de 1–2 dígitos é decimal ("12,5", "12.50").
 * - Um separador seguido de exatamente 3 dígitos é milhar ("1.234").
 */
export function parseLooseNumber(text: string): number | null {
  if (!/^\d[\d.,]*$/.test(text) || /[.,]$/.test(text)) return null
  const lastDot = text.lastIndexOf('.')
  const lastComma = text.lastIndexOf(',')
  let normalized: string
  if (lastDot >= 0 && lastComma >= 0) {
    const decimalSep = lastDot > lastComma ? '.' : ','
    const thousandSep = decimalSep === '.' ? ',' : '.'
    const [intPart, decPart, ...rest] = text.split(decimalSep)
    if (rest.length || decPart === undefined || decPart.length > 2) return null
    if (!isValidGrouping(intPart, thousandSep)) return null
    normalized = `${intPart.split(thousandSep).join('')}.${decPart}`
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? '.' : ','
    const parts = text.split(sep)
    if (parts.length === 2 && parts[1].length <= 2) {
      normalized = `${parts[0]}.${parts[1]}`
    } else if (isValidGrouping(text, sep)) {
      normalized = parts.join('')
    } else {
      return null
    }
  } else {
    normalized = text
  }
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

function isValidGrouping(intPart: string, sep: string): boolean {
  if (!intPart.includes(sep)) return /^\d+$/.test(intPart)
  const groups = intPart.split(sep)
  return /^\d{1,3}$/.test(groups[0]) && groups.slice(1).every((g) => /^\d{3}$/.test(g))
}

/** Centavos → texto para um campo editável: 123456 → "1.234,56" */
export function centsToInput(cents: number): string {
  return formatBRL(cents, { noSymbol: true })
}
