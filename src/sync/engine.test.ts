import { resetDb } from '@/db/test-setup'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTransactions, deleteTransactions, ensureDefaultCategories, saveCategory, saveStartBalance, updateTransaction } from '@/db/mutations'
import { db } from '@/db/schema'
import { TABLES, type TableName } from '@/domain/types'
import { signOut, startSession } from './auth'
import { __resetSyncState, __setRemote, syncNow, syncStore } from './engine'
import { SyncError, toSyncError } from './errors'
import { __resetSession, loadSession, saveSession, type SessionUser } from './session'
import { fromRow, toRow, type ChangeSet, type Profile, type RemoteStore } from './supabase'

/**
 * Supabase em memória com as mesmas regras do schema.sql: uma linha por
 * (user_id, id), "o último a gravar vence" pelo updated_at e synced_at
 * carimbado pelo servidor.
 */
class FakeServer implements RemoteStore {
  rows = new Map<string, Record<string, unknown>>()
  profiles = new Map<string, Profile>()
  sessionUser: string | null = null
  fail: unknown = null
  pulls: (string | null)[] = []
  private clock = Date.parse('2026-12-09T12:00:00.000Z')

  private stamp() {
    this.clock += 1000
    return new Date(this.clock).toISOString().replace('Z', '+00:00')
  }

  private check() {
    if (this.fail) throw toSyncError(this.fail)
  }

  async userId() {
    this.check()
    return this.sessionUser
  }

  async pull(since: string | null) {
    this.check()
    this.pulls.push(since)
    const data: Partial<Record<TableName, Record<string, unknown>[]>> = {}
    let cursor: string | null = null
    for (const [key, row] of this.rows) {
      const [user, table] = key.split('|') as [string, TableName]
      if (user !== this.sessionUser) continue
      if (since && Date.parse(String(row.synced_at)) < Date.parse(since)) continue
      ;(data[table] ??= []).push(fromRow(table, row))
      const t = new Date(String(row.synced_at)).toISOString()
      if (!cursor || t > cursor) cursor = t
    }
    return { data, cursor }
  }

  async push(userId: string, changes: ChangeSet) {
    this.check()
    if (userId !== this.sessionUser) throw new SyncError('FORBIDDEN')
    for (const table of TABLES) {
      for (const record of changes[table] ?? []) {
        const row = toRow(table, record as never, userId)
        const key = `${userId}|${table}|${String(row.id)}`
        const old = this.rows.get(key)
        if (old && Date.parse(String(row.updated_at)) < Date.parse(String(old.updated_at))) continue
        this.rows.set(key, { ...row, created_at: old?.created_at ?? row.created_at, synced_at: this.stamp() })
      }
    }
  }

  async profile(userId: string) {
    this.check()
    return this.profiles.get(userId) ?? null
  }

  /** Edição feita em outro aparelho da mesma conta. */
  edit(userId: string, table: TableName, id: string, patch: Record<string, unknown>) {
    const key = `${userId}|${table}|${id}`
    const old = this.rows.get(key)
    this.rows.set(key, { ...old, user_id: userId, id, ...patch, synced_at: this.stamp() })
  }

  of(userId: string, table: TableName) {
    return [...this.rows.entries()].filter(([k]) => k.startsWith(`${userId}|${table}|`)).map(([, r]) => r)
  }
}

const GUS: SessionUser = { id: 'u-gus', name: 'Gustavo', email: 'gus@example.com', role: 'admin' }
const ANA: SessionUser = { id: 'u-ana', name: 'Ana', email: 'ana@example.com', role: 'member' }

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

let server: FakeServer

async function login(user: SessionUser) {
  server.sessionUser = user.id
  server.profiles.set(user.id, { name: user.name, email: user.email, role: user.role })
  await startSession(user)
}

beforeEach(async () => {
  await resetDb()
  __resetSession()
  __resetSyncState()
  await ensureDefaultCategories()
  server = new FakeServer()
  __setRemote(server)
})

afterEach(() => {
  __setRemote(null)
})

describe('sincronização app ⇄ Supabase', () => {
  it('sem as chaves do Supabase: fica "unconfigured"', async () => {
    __setRemote(null)
    const report = await syncNow()
    expect(report.ok).toBe(true)
    expect(syncStore.get().phase).toBe('unconfigured')
  })

  it('sem login: fica "signedOut" e não fala com o servidor', async () => {
    await syncNow()
    expect(syncStore.get().phase).toBe('signedOut')
    expect(server.pulls).toHaveLength(0)
  })

  it('primeira sincronização envia categorias e lançamentos e esvazia a fila', async () => {
    await login(GUS)
    await createTransactions([draft])
    const report = await syncNow()
    expect(report).toMatchObject({ ok: true })
    expect(syncStore.get().phase).toBe('idle')
    expect(server.of(GUS.id, 'transactions')).toHaveLength(1)
    expect(server.of(GUS.id, 'transactions')[0]).toMatchObject({ description: 'Gasolina', amount_cents: 2500, user_id: GUS.id })
    expect(server.of(GUS.id, 'categories').length).toBeGreaterThan(10)
    expect(await db.outbox.count()).toBe(0)
  })

  it('edição feita em outro aparelho aparece aqui', async () => {
    await login(GUS)
    const [t] = await createTransactions([draft])
    await syncNow()
    server.edit(GUS.id, 'transactions', t.id, { description: 'Etanol', updated_at: '2030-01-01T00:00:00+00:00' })
    await syncNow()
    expect((await db.transactions.get(t.id))?.description).toBe('Etanol')
  })

  it('registro novo de outro aparelho chega com os campos certos', async () => {
    await login(GUS)
    await syncNow()
    server.edit(GUS.id, 'transactions', 'remoto-1', {
      date: '2026-12-08',
      description: 'Farmácia',
      amount_cents: 1990,
      type: 'expense',
      category_id: 'cat-saude',
      payment: 'credito',
      installment_index: 1,
      installment_total: 3,
      group_id: 'g1',
      recurring_id: null,
      note: 'x',
      created_at: '2026-12-08T10:00:00.123+00:00',
      updated_at: '2026-12-08T10:00:00.123+00:00',
      deleted: false,
    })
    await syncNow()
    expect(await db.transactions.get('remoto-1')).toEqual({
      id: 'remoto-1',
      date: '2026-12-08',
      description: 'Farmácia',
      amountCents: 1990,
      type: 'expense',
      categoryId: 'cat-saude',
      payment: 'credito',
      installmentIndex: 1,
      installmentTotal: 3,
      groupId: 'g1',
      recurringId: null,
      note: 'x',
      createdAt: '2026-12-08T10:00:00.123Z',
      updatedAt: '2026-12-08T10:00:00.123Z',
      deleted: false,
    })
  })

  it('edição e exclusão no app chegam no servidor', async () => {
    await login(GUS)
    const [t] = await createTransactions([draft])
    await syncNow()
    await updateTransaction(t.id, { description: 'Posto' })
    await syncNow({ pull: false })
    expect(server.of(GUS.id, 'transactions')[0]).toMatchObject({ description: 'Posto' })
    await deleteTransactions([t.id])
    await syncNow({ pull: false })
    expect(server.of(GUS.id, 'transactions')[0]).toMatchObject({ deleted: true })
  })

  it('categoria (com ordem e palavras-chave) e saldo vão e voltam', async () => {
    await login(GUS)
    const cat = await saveCategory({ name: 'Pets', emoji: '🐶', color: '#22c55e', kind: 'expense', keywords: ['ração'], order: 7 })
    await saveStartBalance({ amountCents: -5000, date: '2026-12-01', setAt: null })
    await syncNow()
    expect(server.of(GUS.id, 'categories').find((r) => r.id === cat.id)).toMatchObject({ sort_order: 7, keywords: ['ração'] })
    expect(server.of(GUS.id, 'settings').find((r) => r.id === 'saldoInicial')?.value).toContain('-5000')

    // Outro aparelho da mesma conta recebe tudo.
    await db.delete()
    await db.open()
    await ensureDefaultCategories()
    await syncNow()
    expect(await db.categories.get(cat.id)).toMatchObject({ order: 7, keywords: ['ração'] })
    expect((await db.settings.get('saldoInicial'))?.value).toContain('-5000')
  })

  it('conflito: a versão local mais nova vence a do servidor', async () => {
    await login(GUS)
    const [t] = await createTransactions([draft])
    await syncNow()
    server.edit(GUS.id, 'transactions', t.id, { description: 'Velha', updated_at: '2000-01-01T00:00:00+00:00' })
    await syncNow()
    expect((await db.transactions.get(t.id))?.description).toBe('Gasolina')
    await syncNow()
    expect(server.of(GUS.id, 'transactions')[0]).toMatchObject({ description: 'Gasolina' })
  })

  it('o cursor do pull anda e volta um pouco por segurança', async () => {
    await login(GUS)
    await createTransactions([draft])
    await syncNow()
    await syncNow()
    expect(server.pulls[0]).toBeNull()
    const last = server.pulls[1]!
    const newest = Math.max(...[...server.rows.values()].map((r) => Date.parse(String(r.synced_at))))
    expect(Date.parse(last)).toBe(newest - 60_000)
  })
})

describe('contas', () => {
  it('cada conta só envia e recebe os próprios dados', async () => {
    await login(GUS)
    await createTransactions([draft])
    await syncNow()

    await login(ANA)
    expect(await db.transactions.count()).toBe(0)
    await createTransactions([{ ...draft, description: 'Dela' }])
    await syncNow()
    expect(server.of(ANA.id, 'transactions').map((r) => r.description)).toEqual(['Dela'])
    expect(server.of(GUS.id, 'transactions').map((r) => r.description)).toEqual(['Gasolina'])
    expect((await db.transactions.toArray()).map((t) => t.description)).toEqual(['Dela'])
  })

  it('entrar com a mesma conta de novo mantém os dados (inclusive o que não foi enviado)', async () => {
    await login(GUS)
    await createTransactions([draft])
    saveSession({ ...loadSession(), active: false })
    await login(GUS)
    expect(await db.transactions.count()).toBe(1)
    expect(await db.outbox.count()).toBeGreaterThan(0)
  })

  it('sair apaga os dados do aparelho e guarda o e-mail para entrar de novo', async () => {
    await login(GUS)
    await createTransactions([draft])
    await signOut()
    expect(await db.transactions.count()).toBe(0)
    expect(loadSession()).toEqual({ user: GUS, active: false })
    await syncNow()
    expect(syncStore.get().phase).toBe('signedOut')
  })

  it('nome e papel mudados no servidor chegam no aparelho', async () => {
    await login(ANA)
    server.profiles.set(ANA.id, { name: 'Ana Clara', email: ANA.email, role: 'admin' })
    await syncNow()
    expect(loadSession().user).toMatchObject({ name: 'Ana Clara', role: 'admin' })
  })

  it('conta removida pelo administrador → pede para entrar, sem apagar nada', async () => {
    await login(ANA)
    await createTransactions([draft])
    server.profiles.delete(ANA.id)
    const report = await syncNow()
    expect(report.error?.code).toBe('UNAUTHORIZED')
    expect(syncStore.get().phase).toBe('signedOut')
    expect(loadSession().active).toBe(false)
    expect(await db.transactions.count()).toBe(1)
  })

  it('sessão do servidor de outra pessoa (ou expirada) → pede para entrar de novo', async () => {
    await login(GUS)
    server.sessionUser = null
    const report = await syncNow()
    expect(report.error?.code).toBe('UNAUTHORIZED')
    expect(syncStore.get().error?.message).toMatch(/sessão expirou/)
    expect(loadSession().active).toBe(false)
  })
})

describe('erros', () => {
  it('sem internet → offline, dados continuam na fila', async () => {
    await login(GUS)
    await createTransactions([draft])
    server.fail = new TypeError('Failed to fetch')
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    try {
      const report = await syncNow()
      expect(report.ok).toBe(false)
      expect(syncStore.get().phase).toBe('offline')
      expect(await db.outbox.count()).toBeGreaterThan(0)
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
    }
    server.fail = null
    expect((await syncNow()).ok).toBe(true)
    expect(await db.outbox.count()).toBe(0)
  })

  it('banco sem o schema.sql → avisa para rodar o SQL', async () => {
    await login(GUS)
    server.fail = { code: 'PGRST205', message: "Could not find the table 'public.transactions'" }
    await syncNow()
    expect(syncStore.get()).toMatchObject({ phase: 'error', error: { code: 'SCHEMA_MISSING' } })
  })

  it('traduz os erros do Supabase', () => {
    expect(toSyncError({ name: 'AuthApiError', code: 'invalid_credentials', message: 'Invalid login credentials', status: 400 }).code).toBe(
      'BAD_LOGIN',
    )
    expect(toSyncError({ code: 'user_already_exists', message: 'User already registered' }).code).toBe('EMAIL_TAKEN')
    expect(toSyncError({ code: 'weak_password', message: 'Password should be at least 8 characters' }).code).toBe('WEAK_PASSWORD')
    expect(toSyncError({ code: 'over_email_send_rate_limit', message: 'x', status: 429 }).code).toBe('TOO_MANY_ATTEMPTS')
    expect(toSyncError({ code: 'otp_expired', message: 'Token has expired or is invalid' }).code).toBe('BAD_CODE')
    expect(toSyncError({ code: 'P0001', message: 'FORBIDDEN' }).code).toBe('FORBIDDEN')
    expect(toSyncError({ code: 'P0001', message: 'TOO_MANY_PEOPLE' }).code).toBe('TOO_MANY_PEOPLE')
    expect(toSyncError({ code: 'PGRST202', message: 'Could not find the function public.app_status' }).code).toBe('SCHEMA_MISSING')
    expect(toSyncError({ code: 'PGRST301', message: 'JWT expired' }).code).toBe('UNAUTHORIZED')
    expect(toSyncError({ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 }).code).toBe('NETWORK')
    const odd = toSyncError(new Error('boom'))
    expect(odd.code).toBe('SERVER')
    expect(odd.message).toContain('boom')
  })
})

describe('formato das linhas', () => {
  it('camelCase ⇄ snake_case, só com as colunas conhecidas', () => {
    const row = toRow(
      'categories',
      {
        id: 'c1',
        name: 'X',
        emoji: '🍕',
        color: '#ff0000',
        kind: 'expense',
        keywords: ['a'],
        order: 2,
        createdAt: 'c',
        updatedAt: 'u',
        deleted: false,
        extra: 'não vai',
      } as never,
      'u1',
    )
    expect(row).toEqual({
      user_id: 'u1',
      id: 'c1',
      name: 'X',
      emoji: '🍕',
      color: '#ff0000',
      kind: 'expense',
      keywords: ['a'],
      sort_order: 2,
      created_at: 'c',
      updated_at: 'u',
      deleted: false,
    })
    expect(fromRow('categories', { ...row, synced_at: 'x' })).toEqual({
      id: 'c1',
      name: 'X',
      emoji: '🍕',
      color: '#ff0000',
      kind: 'expense',
      keywords: ['a'],
      order: 2,
      createdAt: 'c',
      updatedAt: 'u',
      deleted: false,
    })
  })
})
