import { resetDb } from './test-setup'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OUTROS_ID } from '@/domain/categories'
import { localChanges } from '@/lib/events'
import {
  adoptStartBalance,
  budgetId,
  createTransactions,
  deleteCategory,
  deleteSetting,
  deleteStartBalance,
  deleteTransactions,
  ensureDefaultCategories,
  generateDueRecurring,
  installmentGroupIds,
  queueEverything,
  restoreTransactions,
  saveCategory,
  saveRecurring,
  saveStartBalance,
  setBudget,
  setSetting,
  updateTransaction,
  wipeLocalData,
} from './mutations'
import { db } from './schema'

const draft = {
  date: '2026-12-09',
  description: 'Açaí',
  amountCents: 1500,
  type: 'expense' as const,
  categoryId: OUTROS_ID,
  payment: null,
  installmentIndex: null,
  installmentTotal: null,
  groupId: null,
  recurringId: null,
  note: '',
}

beforeEach(async () => {
  await resetDb()
  await ensureDefaultCategories()
  await db.outbox.clear()
})

describe('mutations', () => {
  it('cria lançamento, carimba campos e enfileira para sync', async () => {
    const listener = vi.fn()
    const off = localChanges.on(listener)
    const [t] = await createTransactions([draft])
    off()
    expect(t.id).toMatch(/[0-9a-f-]{36}/)
    expect(t.createdAt).toBe(t.updatedAt)
    expect(t.deleted).toBe(false)
    expect(await db.transactions.get(t.id)).toEqual(t)
    expect(await db.outbox.get(`transactions:${t.id}`)).toMatchObject({ table: 'transactions', id: t.id })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('várias edições do mesmo registro viram uma entrada na fila', async () => {
    const [t] = await createTransactions([draft])
    await updateTransaction(t.id, { amountCents: 2000 })
    await updateTransaction(t.id, { amountCents: 2500 })
    expect(await db.outbox.count()).toBe(1)
    const saved = await db.transactions.get(t.id)
    expect(saved?.amountCents).toBe(2500)
    expect(saved!.updatedAt > t.updatedAt).toBe(true)
  })

  it('aprende ao mudar a categoria: "açaí" → Alimentação', async () => {
    const [t] = await createTransactions([draft])
    await updateTransaction(t.id, { categoryId: 'cat-alimentacao' })
    const alimentacao = await db.categories.get('cat-alimentacao')
    expect(alimentacao?.keywords).toContain('açaí')
    expect(await db.outbox.get('categories:cat-alimentacao')).toBeDefined()
  })

  it('não aprende quando learn=false', async () => {
    const [t] = await createTransactions([draft])
    await updateTransaction(t.id, { categoryId: 'cat-lazer' }, { learn: false })
    expect((await db.categories.get('cat-lazer'))?.keywords).not.toContain('açaí')
  })

  it('exclusão é soft delete e pode ser desfeita', async () => {
    const [t] = await createTransactions([draft])
    await deleteTransactions([t.id])
    expect((await db.transactions.get(t.id))?.deleted).toBe(true)
    await restoreTransactions([t.id])
    expect((await db.transactions.get(t.id))?.deleted).toBe(false)
  })

  it('encontra todas as parcelas do grupo', async () => {
    const created = await createTransactions([
      { ...draft, groupId: 'g1', installmentIndex: 1, installmentTotal: 2 },
      { ...draft, groupId: 'g1', installmentIndex: 2, installmentTotal: 2, date: '2027-01-09' },
      { ...draft },
    ])
    expect((await installmentGroupIds(created[0])).sort()).toEqual([created[0].id, created[1].id].sort())
    expect(await installmentGroupIds(created[2])).toEqual([created[2].id])
  })

  it('categorias: cria, deduplica palavras-chave, exclui (exceto Outros)', async () => {
    const cat = await saveCategory({ name: 'Pets', emoji: '🐶', color: '#000000', kind: 'expense', keywords: ['Ração', 'ração', ' racao ', 'vet'] })
    expect(cat.keywords).toEqual(['ração', 'vet'])
    expect(cat.order).toBeGreaterThan(10)
    await deleteCategory(cat.id)
    expect((await db.categories.get(cat.id))?.deleted).toBe(true)
    await expect(deleteCategory(OUTROS_ID)).rejects.toThrow()
  })

  it('padrões só são criados uma vez', async () => {
    const before = await db.categories.count()
    await ensureDefaultCategories()
    expect(await db.categories.count()).toBe(before)
  })

  it('orçamento: um por categoria, remover = soft delete', async () => {
    await setBudget('cat-lazer', 50000)
    await setBudget('cat-lazer', 60000)
    expect(await db.budgets.count()).toBe(1)
    expect((await db.budgets.get(budgetId('cat-lazer')))?.amountCents).toBe(60000)
    await setBudget('cat-lazer', null)
    expect((await db.budgets.get(budgetId('cat-lazer')))?.deleted).toBe(true)
    await setBudget('cat-lazer', 10000)
    expect((await db.budgets.get(budgetId('cat-lazer')))?.deleted).toBe(false)
  })

  it('fixos geram lançamentos uma única vez', async () => {
    await saveRecurring({
      description: 'Internet',
      amountCents: 9990,
      type: 'expense',
      categoryId: 'cat-contas',
      payment: 'debito',
      dayOfMonth: 1,
      startMonth: '2026-11',
      endMonth: null,
      active: true,
    })
    const first = await generateDueRecurring('2026-12-09')
    expect(first.map((t) => t.date)).toEqual(['2026-11-01', '2026-12-01'])
    expect(await generateDueRecurring('2026-12-09')).toHaveLength(0)
    // Excluir o lançamento de um mês não faz ele voltar.
    await deleteTransactions([first[0].id])
    expect(await generateDueRecurring('2026-12-09')).toHaveLength(0)
  })

  it('preferência sincronizada', async () => {
    await setSetting('monthlyBudgetCents', '500000')
    expect((await db.settings.get('monthlyBudgetCents'))?.value).toBe('500000')
    expect(await db.outbox.get('settings:monthlyBudgetCents')).toBeDefined()
  })

  it('remover preferência marca como excluída e vai para a fila', async () => {
    await setSetting('monthlyBudgetCents', '500000')
    await db.outbox.clear()
    await deleteSetting('monthlyBudgetCents')
    expect(await db.settings.get('monthlyBudgetCents')).toMatchObject({ deleted: true })
    expect(await db.outbox.get('settings:monthlyBudgetCents')).toBeDefined()
    await setSetting('monthlyBudgetCents', '100')
    expect(await db.settings.get('monthlyBudgetCents')).toMatchObject({ deleted: false, value: '100' })
  })

  it('saldo do aparelho passa para a conta ao entrar', async () => {
    const start = { amountCents: 12_345, date: '2026-12-09', setAt: null }
    await saveStartBalance(start)
    expect(await adoptStartBalance('u1')).toBe(true)
    expect(await db.settings.get('saldoInicial')).toBeUndefined()
    expect(await db.outbox.get('settings:saldoInicial')).toBeUndefined()
    expect(JSON.parse((await db.settings.get('saldoInicial:u1'))!.value)).toEqual(start)
    expect(await db.outbox.get('settings:saldoInicial:u1')).toBeDefined()
    expect(await adoptStartBalance('u1')).toBe(false)
  })

  it('não troca um saldo que a conta já tem', async () => {
    await setSetting('saldoInicial:u1', '{"amountCents":1,"date":"2026-12-01","setAt":null}')
    await saveStartBalance({ amountCents: 999, date: '2026-12-09', setAt: null })
    await adoptStartBalance('u1')
    expect((await db.settings.get('saldoInicial:u1'))!.value).toContain('"amountCents":1,')
    expect(await db.settings.get('saldoInicial')).toBeUndefined()
  })

  it('remover o saldo', async () => {
    await saveStartBalance({ amountCents: 5, date: '2026-12-09', setAt: null })
    await deleteStartBalance()
    expect(await db.settings.get('saldoInicial')).toMatchObject({ deleted: true })
  })

  it('apagar dados locais recria só as categorias padrão', async () => {
    await createTransactions([draft])
    await wipeLocalData()
    expect(await db.transactions.count()).toBe(0)
    expect(await db.categories.count()).toBeGreaterThan(10)
  })

  it('reenviar tudo coloca todos os registros na fila', async () => {
    await createTransactions([draft, draft])
    await db.outbox.clear()
    const n = await queueEverything()
    expect(n).toBe((await db.categories.count()) + 2)
    expect(await db.outbox.count()).toBe(n)
  })
})

describe('dados de exemplo', () => {
  it('carrega e remove sem tocar nos dados reais', async () => {
    const { loadSampleData, removeSampleData, hasSampleData } = await import('./sample')
    const [real] = await createTransactions([draft])
    const n = await loadSampleData()
    expect(n).toBeGreaterThan(50)
    expect(await hasSampleData()).toBe(true)
    expect((await db.recurring.toArray()).length).toBeGreaterThan(3)
    expect((await db.transactions.toArray()).some((t) => t.recurringId?.startsWith('demo-'))).toBe(true)
    expect((await db.budgets.toArray()).filter((b) => !b.deleted).length).toBe(5)
    await removeSampleData()
    expect(await hasSampleData()).toBe(false)
    const alive = (await db.transactions.toArray()).filter((t) => !t.deleted)
    expect(alive.map((t) => t.id)).toEqual([real.id])
    expect((await db.budgets.toArray()).filter((b) => !b.deleted)).toHaveLength(0)
    expect((await db.recurring.toArray()).every((r) => r.deleted)).toBe(true)
  })
})
