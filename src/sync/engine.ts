/**
 * Motor de sincronização offline-first.
 *
 *   enviar (push)  → manda a fila local (outbox) para o Supabase, em lotes
 *   receber (pull) → busca o que mudou no Supabase desde a última vez
 *
 * Quando roda:
 *   • ao abrir o app e a cada 3 minutos com o app aberto (push + pull);
 *   • 1,2 s depois de qualquer gravação local (só push);
 *   • quando a internet volta e quando o app volta a ficar visível;
 *   • no botão "Sincronizar agora".
 */
import { generateDueRecurring, queueEverything } from '@/db/mutations'
import { db, getMeta, setMeta, type OutboxEntry } from '@/db/schema'
import { TABLES, type TableName } from '@/domain/types'
import { todayISO } from '@/lib/dates'
import { localChanges } from '@/lib/events'
import { SyncError, toSyncError, type SyncErrorCode } from './errors'
import { applyRemote } from './merge'
import { sanitizeRecords } from './sanitize'
import { isSignedIn, loadSession, markSignedOut, sessionChanges, updateSessionUser, type SessionUser } from './session'
import { supabaseConfigured, supabaseRemote, type ChangeSet, type RemoteStore } from './supabase'

/** `unconfigured`: o deploy não tem as chaves do Supabase. `signedOut`: falta entrar. */
export type SyncPhase = 'unconfigured' | 'signedOut' | 'idle' | 'syncing' | 'offline' | 'error'

export interface SyncState {
  phase: SyncPhase
  lastSyncAt: string | null
  error: { code: SyncErrorCode; message: string } | null
}

export interface SyncReport {
  ok: boolean
  pushed: number
  pulled: number
  error?: SyncError
}

export const PULL_INTERVAL_MS = 3 * 60_000
const PUSH_DEBOUNCE_MS = 1_200
const BATCH_SIZE = 200
/** Margem de segurança no cursor do pull (reaplicar é inofensivo). */
const CURSOR_OVERLAP_MS = 60_000
const CURSOR_KEY = 'sync.pullCursor'
const TARGET_KEY = 'sync.target'
const LAST_SYNC_KEY = 'cg.lastSyncAt'

/* ── Estado observável (useSyncExternalStore) ─────────────── */

let state: SyncState = {
  phase: 'unconfigured',
  lastSyncAt: readLastSync(),
  error: null,
}
const listeners = new Set<() => void>()

function readLastSync(): string | null {
  try {
    return localStorage.getItem(LAST_SYNC_KEY)
  } catch {
    return null
  }
}

function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch }
  if (patch.lastSyncAt) {
    try {
      localStorage.setItem(LAST_SYNC_KEY, patch.lastSyncAt)
    } catch {
      /* ignore */
    }
  }
  for (const l of [...listeners]) l()
}

export const syncStore = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}

/* ── Sincronização ────────────────────────────────────────── */

let remote: RemoteStore = supabaseRemote
let configured = supabaseConfigured

/** Para testes: troca o servidor por um em memória. */
export function __setRemote(next: RemoteStore | null) {
  remote = next ?? supabaseRemote
  configured = next ? () => true : supabaseConfigured
}

let running: Promise<SyncReport> | null = null
let pendingRerun: { pull: boolean } | null = null
let lastAttemptAt = 0

export interface SyncOptions {
  /** Também buscar mudanças do servidor (padrão: true). */
  pull?: boolean
}

export function syncNow(opts: SyncOptions = {}): Promise<SyncReport> {
  const wantPull = opts.pull !== false
  if (!configured()) {
    setState({ phase: 'unconfigured', error: null })
    return Promise.resolve({ ok: true, pushed: 0, pulled: 0 })
  }
  const session = loadSession()
  if (!isSignedIn(session)) {
    // Mantém o aviso de sessão expirada, se foi isso que aconteceu.
    setState({ phase: 'signedOut', error: state.error?.code === 'UNAUTHORIZED' ? state.error : null })
    return Promise.resolve({ ok: true, pushed: 0, pulled: 0 })
  }
  if (running) {
    pendingRerun = { pull: (pendingRerun?.pull ?? false) || wantPull }
    return running
  }
  running = runSync(session.user, wantPull).finally(() => {
    running = null
    const next = pendingRerun
    pendingRerun = null
    if (next) void syncNow(next)
  })
  return running
}

async function runSync(user: SessionUser, wantPull: boolean): Promise<SyncReport> {
  lastAttemptAt = Date.now()
  setState({ phase: 'syncing' })
  let pushed = 0
  let pulled = 0
  try {
    // A sessão do servidor tem que ser da mesma pessoa que o app mostra.
    const serverUser = await remote.userId()
    if (serverUser !== user.id) throw new SyncError('UNAUTHORIZED')
    await ensureTarget(user.id)
    pushed += await pushAll(user.id)
    if (wantPull) {
      pulled = await pullAll()
      const generated = await generateDueRecurring(todayISO())
      if (generated.length) pushed += await pushAll(user.id)
      const profile = await remote.profile(user.id)
      if (!profile) throw new SyncError('UNAUTHORIZED')
      updateSessionUser({ name: profile.name || user.name, role: profile.role })
    }
    setState({ phase: 'idle', error: null, lastSyncAt: new Date().toISOString() })
    return { ok: true, pushed, pulled }
  } catch (err) {
    const error = toSyncError(err)
    if (error.code === 'UNAUTHORIZED') {
      // Sessão recusada: os dados continuam no aparelho; falta só entrar de novo.
      setState({ phase: 'signedOut', error: { code: error.code, message: error.message } })
      markSignedOut()
      return { ok: false, pushed, pulled, error }
    }
    setState({ phase: error.code === 'OFFLINE' ? 'offline' : 'error', error: { code: error.code, message: error.message } })
    return { ok: false, pushed, pulled, error }
  }
}

/**
 * Primeira sincronização desta conta neste aparelho: zera o cursor e coloca
 * TODOS os dados locais na fila (ex.: as categorias padrão).
 */
async function ensureTarget(userId: string) {
  const target = await getMeta<string>(TARGET_KEY)
  if (target === userId) return
  await setMeta(CURSOR_KEY, null)
  await queueEverything()
  await setMeta(TARGET_KEY, userId)
}

async function pushAll(userId: string): Promise<number> {
  let total = 0
  for (let round = 0; round < 100; round++) {
    const entries = await db.outbox.orderBy('queuedAt').limit(BATCH_SIZE).toArray()
    if (entries.length === 0) break
    const changes: ChangeSet = {}
    const missing: string[] = []
    for (const table of TABLES) {
      const ids = entries.filter((e) => e.table === table).map((e) => e.id)
      if (!ids.length) continue
      const records = await db.tableOf(table).bulkGet(ids)
      const found = records.filter((r): r is NonNullable<typeof r> => Boolean(r))
      ids.forEach((id, i) => {
        if (!records[i]) missing.push(`${table}:${id}`)
      })
      ;(changes as Record<TableName, unknown[]>)[table] = found
    }
    if (missing.length) await db.outbox.bulkDelete(missing)
    const hasData = Object.values(changes).some((list) => list && list.length)
    if (hasData) await remote.push(userId, changes)
    await removeSent(entries)
    total += entries.length - missing.length
  }
  return total
}

/** Remove da fila só o que não foi editado de novo durante o envio. */
async function removeSent(entries: OutboxEntry[]) {
  await db.transaction('rw', db.outbox, async () => {
    const current = await db.outbox.bulkGet(entries.map((e) => e.key))
    const done = entries.filter((e, i) => current[i] && current[i]!.queuedAt === e.queuedAt).map((e) => e.key)
    await db.outbox.bulkDelete(done)
  })
}

async function pullAll(): Promise<number> {
  const cursor = await getMeta<string | null>(CURSOR_KEY)
  const since = cursor ? new Date(Date.parse(cursor) - CURSOR_OVERLAP_MS).toISOString() : null
  const result = await remote.pull(since)
  let applied = 0
  for (const table of TABLES) {
    const records = sanitizeRecords(table, result.data?.[table])
    applied += (await applyRemote(table, records)).applied
  }
  if (result.cursor) await setMeta(CURSOR_KEY, result.cursor)
  return applied
}

/* ── Agendamento automático ───────────────────────────────── */

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let debouncePull = false

export function scheduleSync(opts: SyncOptions = {}, delay = PUSH_DEBOUNCE_MS) {
  debouncePull = debouncePull || opts.pull !== false
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    const pullToo = debouncePull
    debouncePull = false
    void syncNow({ pull: pullToo })
  }, delay)
}

let stopAuto: (() => void) | null = null

export function startAutoSync(): () => void {
  if (stopAuto) return stopAuto
  const offLocal = localChanges.on(() => scheduleSync({ pull: false }))
  // Ao entrar (ou ao sair), sincroniza/atualiza o status na hora.
  let wasSignedIn = isSignedIn(loadSession())
  const offSession = sessionChanges.on((s) => {
    const now = isSignedIn(s)
    if (now !== wasSignedIn) {
      wasSignedIn = now
      void syncNow()
    }
  })
  const onOnline = () => void syncNow()
  const onOffline = () => {
    if (isSignedIn(loadSession())) setState({ phase: 'offline' })
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible' && Date.now() - lastAttemptAt > 30_000) void syncNow()
  }
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  document.addEventListener('visibilitychange', onVisible)
  const interval = setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow()
  }, PULL_INTERVAL_MS)
  void syncNow()

  stopAuto = () => {
    offLocal()
    offSession()
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    document.removeEventListener('visibilitychange', onVisible)
    clearInterval(interval)
    stopAuto = null
  }
  return stopAuto
}

/** Para testes: volta ao estado inicial. */
export function __resetSyncState() {
  running = null
  pendingRerun = null
  lastAttemptAt = 0
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = null
  state = { phase: 'unconfigured', lastSyncAt: null, error: null }
}
