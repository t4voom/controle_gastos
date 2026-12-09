import { describe, expect, it } from 'vitest'
import { defaultCategories } from '@/domain/categories'
import type { Category, Transaction } from '@/domain/types'
import { csvAmount, transactionsToCSV } from './csv'

const cats = new Map<string, Category>(defaultCategories().map((c) => [c.id, c]))
const base: Omit<Transaction, 'id' | 'date' | 'description' | 'amountCents' | 'type' | 'categoryId'> = {
  payment: null,
  installmentIndex: null,
  installmentTotal: null,
  groupId: null,
  recurringId: null,
  note: '',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  deleted: false,
}

describe('CSV', () => {
  it('valores no formato brasileiro, sem milhar', () => {
    expect(csvAmount(123456)).toBe('1234,56')
    expect(csvAmount(-5)).toBe('-0,05')
    expect(csvAmount(0)).toBe('0,00')
  })

  it('gera cabeçalho, BOM, ; e linhas ordenadas por data', () => {
    const csv = transactionsToCSV(
      [
        { ...base, id: 'b', date: '2026-12-05', description: 'Salário', amountCents: 300000, type: 'income', categoryId: 'cat-salario', payment: 'pix' },
        { ...base, id: 'a', date: '2026-12-01', description: 'Tênis; corrida', amountCents: 6667, type: 'expense', categoryId: 'cat-compras', payment: 'credito', installmentIndex: 1, installmentTotal: 3, note: 'disse "ok"' },
        { ...base, id: 'c', date: '2026-12-02', description: 'Apagado', amountCents: 1, type: 'expense', categoryId: 'cat-outros', deleted: true },
      ],
      cats,
    )
    expect(csv.startsWith('﻿Data;Descrição;Valor;Tipo;Categoria;Pagamento;Parcela;Observação\r\n')).toBe(true)
    const lines = csv.trim().split('\r\n')
    expect(lines).toHaveLength(3)
    expect(lines[1]).toBe('01/12/2026;"Tênis; corrida";-66,67;Gasto;Compras;Crédito;1/3;"disse ""ok"""')
    expect(lines[2]).toBe('05/12/2026;Salário;3000,00;Entrada;Salário;Pix;;')
  })

  it('neutraliza fórmulas', () => {
    const csv = transactionsToCSV([{ ...base, id: 'x', date: '2026-12-01', description: '=HYPERLINK("x")', amountCents: 100, type: 'expense', categoryId: 'cat-outros' }], cats)
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
  })
})
