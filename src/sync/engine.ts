/**
 * Motor de sincronização offline-first.
 *
 *   enviar (push)  → manda a fila local (outbox) para a planilha, em lotes
 *   receber (pull) → busca o que mudou na planilha desde a última vez
 *
 * Quando roda:
 *   • ao abrir o app e a cada 3 minutos com o app aberto (push + pull);
 *   • 1,2 s depois de qualquer gravação local (só push);
 *   • quando a internet volta e quando o app volta a ficar visível;
 *   • no botão "Sincronizar agora".
 */
import { claimUnownedTransactions, generateDueRecurring, queueEverything } from '@/db/mutations'
import { db, getMeta, setMeta, type OutboxEntry } from '@/db/schema'
import { TABLES, type TableName } from '@/domain/types'
import { todayISO } from '@/lib/dates'
import { localChanges } from '@/lib/events'
import { pull, push, SyncError, type ChangeSet, type SyncErrorCode } from './api'
import { configChanges, dropSession, isSignedIn, loadConfig, type SheetsConfig } from './config'
import { applyRemote } from './merge'
import { savePeople } from './people'
import { sanitizeRecords } from './sanitize'

/** `signedOut`: há planilha, mas a pessoa precisa entrar (saiu ou a sessão expirou). */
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

let running: Promise<SyncReport> | null = null
let pendingRerun: { pull: boolean } | null = null
let lastAttemptAt = 0

export interface SyncOptions {
  /** Também buscar mudanças da planilha (padrão: true). */
  pull?: boolean
}

export function syncNow(opts: SyncOptions = {}): Promise<SyncReport> {
  const wantPull = opts.pull !== false
  const config = loadConfig()
  if (!config) {
    setState({ phase: 'unconfigured', error: null })
    return Promise.resolve({ ok: true, pushed: 0, pulled: 0 })
  }
  if (!isSignedIn(config)) {
    // Mantém o aviso de sessão expirada, se foi isso que aconteceu.
    setState({ phase: 'signedOut', error: state.error?.code === 'UNAUTHORIZED' ? state.error : null })
    return Promise.resolve({ ok: true, pushed: 0, pulled: 0 })
  }
  if (running) {
    pendingRerun = { pull: (pendingRerun?.pull ?? false) || wantPull }
    return running
  }
  running = runSync(config, wantPull).finally(() => {
    running = null
    const next = pendingRerun
    pendingRerun = null
    if (next) void syncNow(next)
  })
  return running
}

async function runSync(config: SheetsConfig, wantPull: boolean): Promise<SyncReport> {
  lastAttemptAt = Date.now()
  setState({ phase: 'syncing' })
  let pushed = 0
  let pulled = 0
  try {
    await ensureTarget(config)
    pushed += await pushAll(config)
    if (wantPull) {
      pulled = await pullAll(config)
      const generated = await generateDueRecurring(todayISO())
      if (generated.length) pushed += await pushAll(config)
    }
    setState({ phase: 'idle', error: null, lastSyncAt: new Date().toISOString() })
    return { ok: true, pushed, pulled }
  } catch (err) {
    const error = err instanceof SyncError ? err : new SyncError('SERVER', err instanceof Error ? err.message : String(err))
    if (error.code === 'UNAUTHORIZED') {
      // Sessão recusada: os dados continuam no aparelho; falta só entrar de novo.
      setState({ phase: 'signedOut', error: { code: error.code, message: error.message } })
      dropSession()
      return { ok: false, pushed, pulled, error }
    }
    setState({ phase: error.code === 'OFFLINE' ? 'offline' : 'error', error: { code: error.code, message: error.message } })
    if (error.code === 'BUSY') scheduleSync({ pull: wantPull }, 5_000)
    return { ok: false, pushed, pulled, error }
  }
}

/**
 * Primeira conexão ou planilha nova (URL mudou): zera o cursor e coloca
 * TODOS os dados locais na fila, para repovoar a planilha.
 */
async function ensureTarget(config: SheetsConfig) {
  const target = await getMeta<string>(TARGET_KEY)
  const url = config.url.trim()
  if (target === url) return
  await setMeta(CURSOR_KEY, null)
  if (config.user) await claimUnownedTransactions(config.user.id)
  await queueEverything()
  await setMeta(TARGET_KEY, url)
}

async function pushAll(config: SheetsConfig): Promise<number> {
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
    if (hasData) await push(config, changes)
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

async function pullAll(config: SheetsConfig): Promise<number> {
  const cursor = await getMeta<string | null>(CURSOR_KEY)
  const since = cursor ? new Date(Date.parse(cursor) - CURSOR_OVERLAP_MS).toISOString() : undefined
  const result = await pull(config, since)
  if (result.people) savePeople(result.people)
  let applied = 0
  for (const table of TABLES) {
    const records = sanitizeRecords(table, result.data?.[table])
    applied += (await applyRemote(table, records)).applied
  }
  await setMeta(CURSOR_KEY, result.serverTime)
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
  const offConfig = configChanges.on(() => void syncNow())
  const onOnline = () => void syncNow()
  const onOffline = () => {
    if (isSignedIn(loadConfig())) setState({ phase: 'offline' })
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
    offConfig()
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
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = null
  state = { phase: 'unconfigured', lastSyncAt: null, error: null }
}
