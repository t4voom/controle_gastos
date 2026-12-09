/**
 * Exportação para CSV no formato que o Excel/Google Planilhas em português
 * abre direto: separador ";", vírgula decimal, datas dd/mm/aaaa e BOM UTF-8
 * (para os acentos aparecerem certos).
 */
import { resolveCategory } from '@/domain/categories'
import { PAYMENT_LABELS, type Category, type Transaction } from '@/domain/types'
import { formatDateBR } from './dates'

const HEADER = ['Data', 'Descrição', 'Valor', 'Tipo', 'Categoria', 'Pagamento', 'Parcela', 'Observação']

function cell(value: string): string {
  // Evita fórmulas maliciosas ao abrir no Excel ("=...", "+...", "-...", "@...").
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** Centavos → "-1234,56" (sem separador de milhar, que confunde planilhas). */
export function csvAmount(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(Math.round(cents))
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`
}

export function transactionsToCSV(txs: Transaction[], categories: Map<string, Category>): string {
  const rows = txs
    .filter((t) => !t.deleted)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((t) => {
      const signed = t.type === 'expense' ? -t.amountCents : t.amountCents
      return [
        formatDateBR(t.date),
        cell(t.description),
        csvAmount(signed), // número puro: não passa por cell()
        t.type === 'income' ? 'Entrada' : 'Gasto',
        cell(resolveCategory(categories, t.categoryId).name),
        t.payment ? PAYMENT_LABELS[t.payment] : '',
        t.installmentTotal ? `${t.installmentIndex}/${t.installmentTotal}` : '',
        cell(t.note),
      ].join(';')
    })
  return '﻿' + [HEADER.join(';'), ...rows].join('\r\n') + '\r\n'
}

/** Compartilha (celular) ou baixa (computador) um arquivo de texto. */
export async function shareOrDownload(filename: string, content: string, mime = 'text/csv;charset=utf-8'): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = new Blob([content], { type: mime })
  const file = new File([blob], filename, { type: mime })
  const coarse = matchMedia('(pointer: coarse)').matches
  if (coarse && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
      // Se o compartilhamento falhar, cai para o download.
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}
