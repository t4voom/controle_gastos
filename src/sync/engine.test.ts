import { resetDb } from '@/db/test-setup'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGasHarness, TEST_SETUP_KEY, type GasHarness } from '../../apps-script/gas-harness'
import { createTransactions, deleteTransactions, ensureDefaultCategories, saveCategory, saveStartBalance, updateTransaction, wipeLocalData } from '@/db/mutations'
import { db } from '@/db/schema'
import { parseStartBalance } from '@/domain/balance'
import { OUTROS_ID } from '@/domain/categories'
import { signOut, startSession } from './account'
import { acceptInvite, createInvite, login, ping, setupOwner, status } from './api'
import { __setFixedSheetsUrl, appLink, checkWebAppUrl, extractWebAppUrl, fixedSheetsUrl, loadConfig, saveConfig, type SheetsConfig } from './config'
import { __resetSyncState, syncNow, syncStore } from './engine'
import { __resetPeople, loadPeople } from './people'

const URL_OK = 'https://script.google.com/macros/s/AKfycbTESTE123/exec'
const OWNER = { name: 'Gustavo', email: 'gus@example.com', password: 'senha-do-dono-1' }

/** Cria a conta do dono na planilha simulada e entra neste "aparelho". */
async function connect(url = URL_OK) {
  const auth = await setupOwner(url, { setupKey: TEST_SETUP_KEY, ...OWNER })
  saveConfig({ url, session: auth.session, user: auth.user })
  return auth
}

const config = () => loadConfig() as SheetsConfig

/** Aparelho "conectado" sem falar com a planilha (para simular falhas de rede). */
const fakeSignedIn = () => saveConfig({ url: URL_OK, session: 'v1.x', user: { id: 'u1', name: 'A', email: 'a@b.co', role: 'owner' } })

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
  localStorage.clear()
  __resetPeople()
  gas = createGasHarness()
  vi.stubGlobal('fetch', gas.fetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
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
    await connect()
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
    await connect()
    await syncNow()
    gas.userEdit('Lancamentos', 2, 'Valor', 31.9)
    await new Promise((r) => setTimeout(r, 5))
    await syncNow()
    expect((await db.transactions.get(t.id))?.amountCents).toBe(3190)
  })

  it('linha criada na planilha aparece no app', async () => {
    await connect()
    await syncNow()
    gas.userAppendRow('Lancamentos', { Data: '08/12/2026', 'Descrição': 'Cinema', Valor: 45, Categoria: 'Lazer' })
    await syncNow()
    const all = await db.transactions.toArray()
    expect(all.find((t) => t.description === 'Cinema')).toMatchObject({ amountCents: 4500, categoryId: 'cat-lazer', date: '2026-12-08' })
  })

  it('edição e exclusão no app chegam na planilha', async () => {
    const [t] = await createTransactions([draft])
    await connect()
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
    await connect()
    await syncNow()
    await updateTransaction(t.id, { categoryId: 'cat-alimentacao' })
    await syncNow()
    const row = gas.ss.getSheetByName('Categorias')!.rowsAsObjects().find((r) => r.id === 'cat-alimentacao')!
    expect(String(row['Palavras-chave'])).toContain('açaí')
  })

  it('conflito: a versão local mais nova vence a da planilha', async () => {
    const [t] = await createTransactions([draft])
    await connect()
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
    await connect()
    await syncNow()
    await wipeLocalData()
    expect(await db.transactions.count()).toBe(0)
    await syncNow()
    expect(await db.transactions.count()).toBe(1)
    expect((await db.categories.toArray()).some((c) => c.name === 'Pets')).toBe(true)
  })

  it('planilha nova (URL nova) é repovoada com os dados locais', async () => {
    await createTransactions([draft])
    await connect()
    await syncNow()
    // A pessoa apagou a planilha e criou outra, com outro script e outra URL.
    gas = createGasHarness()
    vi.stubGlobal('fetch', gas.fetch)
    await connect(URL_OK.replace('TESTE123', 'NOVA456'))
    await syncNow()
    expect(lancamentos()).toHaveLength(1)
  })
})

describe('contas', () => {
  it('lançamento feito no app leva o autor; a planilha mostra o nome', async () => {
    const auth = await connect()
    const [t] = await createTransactions([draft])
    expect(t.authorId).toBe(auth.user.id)
    await syncNow()
    expect(lancamentos()[0]).toMatchObject({ Quem: 'Gustavo', autorId: auth.user.id })
    expect(loadPeople().map((p) => p.name)).toEqual(['Gustavo'])
  })

  it('primeira conexão: lançamentos feitos antes passam a ser de quem conectou', async () => {
    const [t] = await createTransactions([draft])
    expect(t.authorId).toBeUndefined()
    const auth = await connect()
    await syncNow()
    expect((await db.transactions.get(t.id))?.authorId).toBe(auth.user.id)
    expect(lancamentos()[0].Quem).toBe('Gustavo')
  })

  it('duas pessoas na mesma planilha veem os lançamentos uma da outra', async () => {
    await connect()
    await createTransactions([draft])
    await syncNow()
    const invite = await createInvite(config())
    // Outro aparelho: banco vazio, entra pelo convite.
    await signOut()
    const ana = await acceptInvite(URL_OK, { code: invite.code, name: 'Ana', email: 'ana@example.com', password: 'senha-da-ana-1' })
    await startSession(URL_OK, ana)
    await createTransactions([{ ...draft, description: 'Mercado' }])
    await syncNow()
    const all = await db.transactions.toArray()
    expect(all.map((t) => [t.description, t.authorId === ana.user.id]).sort()).toEqual([
      ['Gasolina', false],
      ['Mercado', true],
    ])
    expect(loadPeople().map((p) => p.name).sort()).toEqual(['Ana', 'Gustavo'])
  })

  it('saldo informado antes de entrar vira da pessoa e vai para a planilha', async () => {
    await saveStartBalance({ amountCents: 150_000, date: '2026-12-09', setAt: null })
    expect(await db.settings.get('saldoInicial')).toBeDefined()
    const auth = await setupOwner(URL_OK, { setupKey: TEST_SETUP_KEY, ...OWNER })
    await startSession(URL_OK, auth)
    await syncNow()
    const key = `saldoInicial:${auth.user.id}`
    expect(await db.settings.get('saldoInicial')).toBeUndefined()
    expect(parseStartBalance((await db.settings.get(key))?.value)).toMatchObject({ amountCents: 150_000 })
    const keys = gas.ss.getSheetByName('Config')!.rowsAsObjects().map((r) => r.Chave)
    expect(keys).toContain(key)
    expect(keys).not.toContain('saldoInicial')
    // Já com conta, o saldo é gravado direto na chave da pessoa.
    await saveStartBalance({ amountCents: 90_000, date: '2026-12-10', setAt: null })
    await syncNow()
    const row = gas.ss.getSheetByName('Config')!.rowsAsObjects().find((r) => r.Chave === key)
    expect(parseStartBalance(String(row?.Valor))).toMatchObject({ amountCents: 90_000, date: '2026-12-10' })
  })

  it('sair apaga os dados do aparelho e mantém a URL para entrar de novo', async () => {
    await connect()
    await createTransactions([draft])
    await syncNow()
    await signOut()
    expect(await db.transactions.count()).toBe(0)
    expect(loadConfig()).toMatchObject({ url: URL_OK, session: '', user: { email: OWNER.email } })
    await syncNow()
    expect(syncStore.get().phase).toBe('signedOut')
    const again = await login(URL_OK, { email: OWNER.email, password: OWNER.password })
    await startSession(URL_OK, again)
    await syncNow()
    expect(await db.transactions.count()).toBe(1)
  })

  it('entrar descartando os dados locais', async () => {
    await connect()
    await syncNow()
    await signOut()
    await createTransactions([{ ...draft, description: 'Teste local' }])
    const again = await login(URL_OK, { email: OWNER.email, password: OWNER.password })
    await startSession(URL_OK, again, { discardLocal: true })
    await syncNow()
    expect(await db.transactions.count()).toBe(0)
    expect(lancamentos()).toHaveLength(0)
  })

  it('sessão renovada pelo script fica guardada', async () => {
    await connect()
    const before = config().session
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 40 * 86400000)
    await syncNow()
    expect(syncStore.get().phase).toBe('idle')
    expect(config().session).not.toBe(before)
  })

  it('status público diz se falta criar a conta do dono', async () => {
    expect(await status(URL_OK)).toMatchObject({ needsSetup: true, spreadsheetName: 'Meus Gastos' })
    await connect()
    expect(await status(URL_OK)).toMatchObject({ needsSetup: false })
  })
})

describe('erros de conexão', () => {
  it('sessão recusada → pede para entrar de novo, sem perder dados', async () => {
    const auth = await connect()
    await createTransactions([draft])
    saveConfig({ ...config(), session: 'v1.sessao.invalida.0.x' })
    const r = await syncNow()
    expect(r.ok).toBe(false)
    expect(syncStore.get().phase).toBe('signedOut')
    expect(syncStore.get().error?.code).toBe('UNAUTHORIZED')
    expect(syncStore.get().error?.message).toContain('Entre de novo')
    expect(config()).toMatchObject({ session: '', user: { id: auth.user.id } })
    expect(await db.transactions.count()).toBe(1)
    expect(await db.outbox.count()).toBeGreaterThan(0)
  })

  it('script antigo (sem contas) → pede para atualizar o Code.gs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: false, apiVersion: 1, error: { code: 'UNAUTHORIZED', message: 'Token inválido.' } }))),
    )
    await expect(status(URL_OK)).rejects.toMatchObject({ code: 'VERSION' })
  })

  it('erros de conta trazem a mensagem do script', async () => {
    await connect()
    await expect(login(URL_OK, { email: OWNER.email, password: 'errada' })).rejects.toMatchObject({
      code: 'BAD_LOGIN',
      message: 'E-mail ou senha incorretos.',
    })
  })

  it('sem internet → offline, dados continuam na fila', async () => {
    await createTransactions([draft])
    vi.stubGlobal('navigator', { onLine: false })
    fakeSignedIn()
    await syncNow()
    expect(syncStore.get().phase).toBe('offline')
    expect(await db.outbox.count()).toBeGreaterThan(0)
  })

  it('falha de rede (URL errada, acesso restrito, script apagado) → NETWORK', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    fakeSignedIn()
    await syncNow()
    expect(syncStore.get().error?.code).toBe('NETWORK')
  })

  it('resposta HTML (não é a API) → NOT_API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Página não encontrada</html>', { status: 200 })))
    fakeSignedIn()
    await syncNow()
    expect(syncStore.get().error?.code).toBe('NOT_API')
  })

  it('URL em formato errado → BAD_URL sem chamar a rede', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    saveConfig({ url: 'https://docs.google.com/spreadsheets/d/abc', session: 'x', user: { id: 'u1', name: 'A', email: 'a@b.co', role: 'owner' } })
    await syncNow()
    expect(syncStore.get().error?.code).toBe('BAD_URL')
    expect(spy).not.toHaveBeenCalled()
  })

  it('tudo vai por POST text/plain (sem preflight CORS) e a sessão nunca vai na URL', async () => {
    const spy = vi.fn(gas.fetch)
    vi.stubGlobal('fetch', spy)
    await createTransactions([draft])
    await connect()
    await syncNow()
    expect(spy.mock.calls.length).toBeGreaterThan(2)
    for (const [url, init] of spy.mock.calls) {
      expect(init?.method).toBe('POST')
      expect(new Headers(init!.headers).get('content-type')).toMatch(/^text\/plain/)
      expect(String(url)).toBe(URL_OK)
    }
  })
})

describe('config', () => {
  it('ping retorna nome da planilha, contagens e a pessoa', async () => {
    await connect()
    const r = await ping(config())
    expect(r.spreadsheetName).toBe('Meus Gastos')
    expect(r.counts.transactions).toBe(0)
    expect(r.user.name).toBe('Gustavo')
  })
  it('valida a URL do Web App', () => {
    expect(checkWebAppUrl(URL_OK)).toBeNull()
    expect(checkWebAppUrl('https://script.google.com/a/macros/empresa.com/s/AKfy_x-1/exec')).toBeNull()
    expect(checkWebAppUrl('https://script.google.com/macros/s/AKfy/dev')).toBe('dev')
    expect(checkWebAppUrl('http://script.google.com/macros/s/AKfy/exec')).toBe('format')
    expect(checkWebAppUrl('')).toBe('empty')
  })
  it('acha a URL do Web App dentro de um link de convite', () => {
    const link = appLink('convite', { u: URL_OK, c: 'ABC' }, 'https://t4voom.github.io/controle_gastos/')
    expect(link).toContain('#/convite?u=https%3A%2F%2Fscript.google.com')
    expect(extractWebAppUrl(link)).toBe(URL_OK)
    expect(extractWebAppUrl(`  ${URL_OK} `)).toBe(URL_OK)
    expect(extractWebAppUrl('qualquer coisa')).toBe('qualquer coisa')
  })

  it('formato antigo da configuração ({url, token}) vira "precisa entrar"', () => {
    localStorage.setItem('cg.sheets', JSON.stringify({ url: URL_OK, token: 'antigo' }))
    expect(loadConfig()).toEqual({ url: URL_OK, session: '', user: null })
  })
})

describe('planilha fixa no deploy', () => {
  const FIXED = 'https://script.google.com/macros/s/AKfycbFIXA/exec'
  afterEach(() => __setFixedSheetsUrl(''))

  it('sem a variável, cada aparelho usa a URL que informou', () => {
    expect(fixedSheetsUrl()).toBe('')
    saveConfig({ url: URL_OK, session: 's', user: null })
    expect(loadConfig()?.url).toBe(URL_OK)
  })

  it('com a variável, a planilha do app vale sempre e a sessão continua', () => {
    __setFixedSheetsUrl(`  ${FIXED} `)
    expect(fixedSheetsUrl()).toBe(FIXED)
    expect(loadConfig()).toBeNull()
    const user = { id: 'u1', name: 'Gustavo', email: 'g@x.co', role: 'owner' as const }
    localStorage.setItem('cg.sheets', JSON.stringify({ url: URL_OK, session: 'v1.abc', user }))
    expect(loadConfig()).toEqual({ url: FIXED, session: 'v1.abc', user })
    localStorage.setItem('cg.sheets', JSON.stringify({ session: '', user }))
    expect(loadConfig()).toEqual({ url: FIXED, session: '', user })
  })

  it('valor inválido é ignorado (o app volta a pedir a URL)', () => {
    __setFixedSheetsUrl('https://script.google.com/macros/s/AKfy/dev')
    expect(fixedSheetsUrl()).toBe('')
    __setFixedSheetsUrl('não é uma url')
    expect(fixedSheetsUrl()).toBe('')
  })

  it('entra só com e-mail e senha na planilha fixa', async () => {
    __setFixedSheetsUrl(URL_OK)
    await setupOwner(fixedSheetsUrl(), { setupKey: TEST_SETUP_KEY, ...OWNER })
    const auth = await login(fixedSheetsUrl(), { email: OWNER.email, password: OWNER.password })
    await startSession(fixedSheetsUrl(), auth)
    await createTransactions([draft])
    const report = await syncNow()
    expect(report.ok).toBe(true)
    expect(lancamentos()).toHaveLength(1)
  })
})
