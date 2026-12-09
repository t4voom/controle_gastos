/**
 * Cliente do Supabase e o "transporte" da sincronização.
 *
 * A URL do projeto e a chave anon vêm do deploy (VITE_SUPABASE_URL e
 * VITE_SUPABASE_ANON_KEY, secrets do GitHub: nunca no código). A chave anon
 * é pública por natureza: quem protege os dados é o RLS do schema.sql.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { TABLES, type TableName, type TableRecordMap } from '@/domain/types'
import { SyncError, toSyncError } from './errors'
import type { Role } from './session'

/* ── Cliente ─────────────────────────────────────────────── */

interface Env {
  url: string
  key: string
}

function readEnv(url: unknown, key: unknown): Env | null {
  const u = typeof url === 'string' ? url.trim().replace(/\/+$/, '') : ''
  const k = typeof key === 'string' ? key.trim() : ''
  return /^https:\/\/[^\s/]+$/.test(u) && k ? { url: u, key: k } : null
}

const env = readEnv(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
let client: SupabaseClient | null = null

/** O deploy tem as chaves do Supabase? */
export function supabaseConfigured(): boolean {
  return !!env || !!client
}

export function getClient(): SupabaseClient {
  if (client) return client
  if (!env) throw new SyncError('NOT_CONFIGURED')
  client = createClient(env.url, env.key, {
    auth: {
      // PKCE: o link do e-mail volta com ?code=… (não mexe no #/rota do app).
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'cg.auth',
    },
  })
  return client
}

/** Para testes. */
export function __setClient(next: SupabaseClient | null): void {
  client = next
}

/* ── Formato das tabelas (camelCase no app ⇄ snake_case no banco) ── */

const COLUMNS: { [T in TableName]: Record<string, string> } = {
  transactions: {
    date: 'date',
    description: 'description',
    amountCents: 'amount_cents',
    type: 'type',
    categoryId: 'category_id',
    payment: 'payment',
    installmentIndex: 'installment_index',
    installmentTotal: 'installment_total',
    groupId: 'group_id',
    recurringId: 'recurring_id',
    note: 'note',
  },
  categories: {
    name: 'name',
    emoji: 'emoji',
    color: 'color',
    kind: 'kind',
    keywords: 'keywords',
    order: 'sort_order',
  },
  budgets: { categoryId: 'category_id', amountCents: 'amount_cents' },
  recurring: {
    description: 'description',
    amountCents: 'amount_cents',
    type: 'type',
    categoryId: 'category_id',
    payment: 'payment',
    dayOfMonth: 'day_of_month',
    startMonth: 'start_month',
    endMonth: 'end_month',
    active: 'active',
  },
  settings: { value: 'value' },
}

const BASE: Record<string, string> = { id: 'id', createdAt: 'created_at', updatedAt: 'updated_at', deleted: 'deleted' }

/** Registro do app → linha do banco (só as colunas conhecidas). */
export function toRow<T extends TableName>(table: T, record: TableRecordMap[T], userId: string): Record<string, unknown> {
  const row: Record<string, unknown> = { user_id: userId }
  const src = record as unknown as Record<string, unknown>
  for (const [field, column] of Object.entries({ ...BASE, ...COLUMNS[table] })) {
    if (src[field] !== undefined) row[column] = src[field]
  }
  return row
}

/** Linha do banco → objeto no formato do app (ainda sem validar: passa pelo sanitize). */
export function fromRow(table: TableName, row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [field, column] of Object.entries({ ...BASE, ...COLUMNS[table] })) {
    if (column in row) out[field] = row[column]
  }
  return out
}

/* ── Transporte da sincronização ─────────────────────────── */

export type RawChanges = { [T in TableName]?: Record<string, unknown>[] }
export type ChangeSet = { [T in TableName]?: TableRecordMap[T][] }

export interface PullResult {
  /** Registros já no formato do app (camelCase), ainda sem validar. */
  data: RawChanges
  /** Maior synced_at visto (ISO), ou null se nada mudou. */
  cursor: string | null
}

export interface Profile {
  name: string
  email: string
  role: Role
}

/** O que o motor precisa do servidor. Os testes usam uma versão em memória. */
export interface RemoteStore {
  /** Quem está logado no servidor (null = sem sessão válida). */
  userId(): Promise<string | null>
  /** Tudo que mudou depois de `since` (ISO; null = tudo). */
  pull(since: string | null): Promise<PullResult>
  /** Grava (upsert); o servidor ignora edições mais antigas que a guardada. */
  push(userId: string, changes: ChangeSet): Promise<void>
  /** Perfil de quem está logado (null = a conta não existe mais). */
  profile(userId: string): Promise<Profile | null>
}

const PAGE = 1000

function fail(error: unknown): never {
  throw toSyncError(error)
}

export const supabaseRemote: RemoteStore = {
  async userId() {
    const { data, error } = await getClient().auth.getSession()
    if (error) fail(error)
    return data.session?.user.id ?? null
  },

  async pull(since) {
    const sb = getClient()
    const data: RawChanges = {}
    let cursor: string | null = null
    for (const table of TABLES) {
      const rows: Record<string, unknown>[] = []
      const seen = new Set<string>()
      let from = since
      // Página por synced_at (>=, ignorando repetidos) para não pular nada.
      for (let page = 0; page < 1000; page++) {
        let q = sb.from(table).select('*').order('synced_at').order('id').limit(PAGE)
        if (from) q = q.gte('synced_at', from)
        const { data: list, error } = await q
        if (error) fail(error)
        const batch = (list ?? []) as Record<string, unknown>[]
        let added = 0
        for (const row of batch) {
          const id = String(row.id)
          if (seen.has(id)) continue
          seen.add(id)
          rows.push(row)
          added++
        }
        if (batch.length < PAGE || added === 0) break
        from = String(batch[batch.length - 1].synced_at)
      }
      data[table] = rows.map((r) => fromRow(table, r))
      for (const r of rows) {
        const t = Date.parse(String(r.synced_at))
        if (Number.isFinite(t) && (!cursor || t > Date.parse(cursor))) cursor = new Date(t).toISOString()
      }
    }
    return { data, cursor }
  },

  async push(userId, changes) {
    const sb = getClient()
    for (const table of TABLES) {
      const list = changes[table] as TableRecordMap[typeof table][] | undefined
      if (!list?.length) continue
      const rows = list.map((r) => toRow(table, r, userId))
      const { error } = await sb.from(table).upsert(rows, { onConflict: 'user_id,id' })
      if (error) fail(error)
    }
  },

  async profile(userId) {
    const { data, error } = await getClient().from('profiles').select('name, email, role').eq('id', userId).maybeSingle()
    if (error) fail(error)
    if (!data) return null
    return {
      name: String(data.name ?? ''),
      email: String(data.email ?? ''),
      role: data.role === 'admin' ? 'admin' : 'member',
    }
  },
}
