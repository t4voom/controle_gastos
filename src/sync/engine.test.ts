import { resetDb } from '@/db/test-setup'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGasHarness, type GasHarness } from '../../apps-script/gas-harness'
import { createTransactions, deleteTransactions, ensureDefaultCategories, saveCategory, updateTransaction, wipeLocalData } from '@/db/mutations'
import { db } from '@/db/schema'
import { OUTROS_ID } from '@/domain/categories'
import { ping } from './api'
import { checkWebAppUrl, generateToken, saveConfig } from './config'
import { __resetSyncState, syncNow, syncStore } from './engine'

const URL_OK = 'https://script.google.com/macros/s/AKfycbTESTE123/exec'
const TOKEN = 'segredo-de-teste-123'

const draft = {
  date: '2026-12-09',
  description: 'Gasolina',
  amountCents: 2500,
  type: 'expense' as const,
  categoryId: 'cat-transporte',
  payment: 'pix' as const,
  installmentIndex: null,
  installmentTotal: null,
  groupId: null,
  recurringId: null,
  note: '',
}

let gas: GasHarness

beforeEach(async () => {
  await resetDb()
  __resetSyncState()
  await ensureDefaultCategories()
  gas = createGasHarness({ token: TOKEN })
  vi.stubGlobal('fetch', gas.fetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const lancamentos = () => gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()

describe('sincronização app ⇄ planilha (ponta a ponta)', () => {
  it('sem configuração: fica "unconfigured" e não chama a rede', async () => {
    const spy = vi.fn(gas.fetch)
    vi.stubGlobal('fetch', spy)
    const r = await syncNow()
    expect(r.ok).toBe(true)
    expect(syncStore.get().phase).toBe('unconfigured')
    expect(spy).not.toHaveBeenCalled()
  })

  it('primeira conexão envia categorias e lançamentos, e esvazia a fila', async () => {
    await createTransactions([draft, { ...draft, description: 'Uber', amountCents: 1800 }])
    saveConfig({ url: URL_OK, token: TOKEN })
    const r = await syncNow()
    expect(r.ok).toBe(true)
    expect(syncStore.get().phase).toBe('idle')
    expect(syncStore.get().lastSyncAt).not.toBeNull()
    expect(lancamentos().map((x) => x['Descrição']).sort()).toEqual(['Gasolina', 'Uber'])
    expect(lancamentos()[0].Categoria).toBe('Transporte')
    expect(gas.ss.getSheetByName('Categorias')!.rowsAsObjects().length).toBeGreaterThan(10)
    expect(await db.outbox.count()).toBe(0)
  })

  it('edição feita na planilha aparece no app', async () => {
    const [t] = await createTransactions([draft])
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    gas.userEdit('Lancamentos', 2, 'Valor', 31.9)
    await new Promise((r) => setTimeout(r, 5))
    await syncNow()
    expect((await db.transactions.get(t.id))?.amountCents).toBe(3190)
  })

  it('linha criada na planilha aparece no app', async () => {
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    gas.userAppendRow('Lancamentos', { Data: '08/12/2026', 'Descrição': 'Cinema', Valor: 45, Categoria: 'Lazer' })
    await syncNow()
    const all = await db.transactions.toArray()
    expect(all.find((t) => t.description === 'Cinema')).toMatchObject({ amountCents: 4500, categoryId: 'cat-lazer', date: '2026-12-08' })
  })

  it('edição e exclusão no app chegam na planilha', async () => {
    const [t] = await createTransactions([draft])
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    await updateTransaction(t.id, { amountCents: 9999 })
    await syncNow({ pull: false })
    expect(lancamentos()[0].Valor).toBe(99.99)
    await deleteTransactions([t.id])
    await syncNow({ pull: false })
    expect(lancamentos()[0].deleted).toBe(true)
  })

  it('categoria aprendida é sincronizada', async () => {
    const [t] = await createTransactions([{ ...draft, description: 'Açaí', categoryId: OUTROS_ID }])
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    await updateTransaction(t.id, { categoryId: 'cat-alimentacao' })
    await syncNow()
    const row = gas.ss.getSheetByName('Categorias')!.rowsAsObjects().find((r) => r.id === 'cat-alimentacao')!
    expect(String(row['Palavras-chave'])).toContain('açaí')
  })

  it('conflito: a versão local mais nova vence a da planilha', async () => {
    const [t] = await createTransactions([draft])
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    gas.userEdit('Lancamentos', 2, 'Valor', 10)
    await new Promise((r) => setTimeout(r, 5))
    await updateTransaction(t.id, { amountCents: 7777 }) // editado depois no app
    await syncNow()
    expect((await db.transactions.get(t.id))?.amountCents).toBe(7777)
    expect(lancamentos()[0].Valor).toBe(77.77)
  })

  it('apagar dados locais e sincronizar restaura tudo da planilha', async () => {
    await createTransactions([draft])
    await saveCategory({ name: 'Pets', emoji: '🐶', color: '#000000', kind: 'expense', keywords: ['ração'] })
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    await wipeLocalData()
    expect(await db.transactions.count()).toBe(0)
    await syncNow()
    expect(await db.transactions.count()).toBe(1)
    expect((await db.categories.toArray()).some((c) => c.name === 'Pets')).toBe(true)
  })

  it('planilha nova (URL nova) é repovoada com os dados locais', async () => {
    await createTransactions([draft])
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    // A pessoa apagou a planilha e criou outra, com outro script e outra URL.
    gas = createGasHarness({ token: TOKEN })
    vi.stubGlobal('fetch', gas.fetch)
    saveConfig({ url: URL_OK.replace('TESTE123', 'NOVA456'), token: TOKEN })
    await syncNow()
    expect(lancamentos()).toHaveLength(1)
  })
})

describe('erros de conexão', () => {
  it('token errado → erro UNAUTHORIZED com mensagem clara', async () => {
    saveConfig({ url: URL_OK, token: 'errado' })
    const r = await syncNow()
    expect(r.ok).toBe(false)
    expect(syncStore.get().phase).toBe('error')
    expect(syncStore.get().error?.code).toBe('UNAUTHORIZED')
    expect(syncStore.get().error?.message).toContain('Token inválido')
  })

  it('script sem token configurado', async () => {
    gas = createGasHarness({ token: null })
    vi.stubGlobal('fetch', gas.fetch)
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    expect(syncStore.get().error?.code).toBe('NO_TOKEN_CONFIGURED')
  })

  it('sem internet → offline, dados continuam na fila', async () => {
    await createTransactions([draft])
    vi.stubGlobal('navigator', { onLine: false })
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    expect(syncStore.get().phase).toBe('offline')
    expect(await db.outbox.count()).toBeGreaterThan(0)
  })

  it('falha de rede (URL errada, acesso restrito, script apagado) → NETWORK', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    expect(syncStore.get().error?.code).toBe('NETWORK')
  })

  it('resposta HTML (não é a API) → NOT_API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Página não encontrada</html>', { status: 200 })))
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    expect(syncStore.get().error?.code).toBe('NOT_API')
  })

  it('URL em formato errado → BAD_URL sem chamar a rede', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    saveConfig({ url: 'https://docs.google.com/spreadsheets/d/abc', token: TOKEN })
    await syncNow()
    expect(syncStore.get().error?.code).toBe('BAD_URL')
    expect(spy).not.toHaveBeenCalled()
  })

  it('POST usa text/plain (sem preflight CORS)', async () => {
    const spy = vi.fn(gas.fetch)
    vi.stubGlobal('fetch', spy)
    await createTransactions([draft])
    saveConfig({ url: URL_OK, token: TOKEN })
    await syncNow()
    const post = spy.mock.calls.find(([, init]) => init?.method === 'POST')!
    expect(new Headers(post[1]!.headers).get('content-type')).toMatch(/^text\/plain/)
    const get = spy.mock.calls.find(([, init]) => init?.method === 'GET')!
    expect(get[1]!.headers).toBeUndefined()
  })
})

describe('config', () => {
  it('ping retorna nome da planilha e contagens', async () => {
    const r = await ping({ url: URL_OK, token: TOKEN })
    expect(r.spreadsheetName).toBe('Meus Gastos')
    expect(r.counts.transactions).toBe(0)
  })
  it('valida a URL do Web App', () => {
    expect(checkWebAppUrl(URL_OK)).toBeNull()
    expect(checkWebAppUrl('https://script.google.com/a/macros/empresa.com/s/AKfy_x-1/exec')).toBeNull()
    expect(checkWebAppUrl('https://script.google.com/macros/s/AKfy/dev')).toBe('dev')
    expect(checkWebAppUrl('http://script.google.com/macros/s/AKfy/exec')).toBe('format')
    expect(checkWebAppUrl('')).toBe('empty')
  })
  it('gera tokens fortes e diferentes', () => {
    const a = generateToken()
    expect(a).toHaveLength(40)
    expect(a).not.toBe(generateToken())
  })
})
