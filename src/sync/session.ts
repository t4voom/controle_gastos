/**
 * Quem está usando este aparelho, lido na hora (localStorage) para a tela
 * nunca piscar o login à toa, mesmo offline.
 *
 * A sessão de verdade (tokens) é guardada e renovada pelo supabase-js; aqui
 * fica só o resumo para a interface e o motor de sincronização.
 */
import { useSyncExternalStore } from 'react'
import { createEmitter } from '@/lib/events'

export type Role = 'admin' | 'member'

export interface SessionUser {
  id: string
  name: string
  email: string
  role: Role
}

export interface LocalSession {
  /** Última pessoa que entrou (mantida ao sair, para preencher o e-mail). */
  user: SessionUser | null
  /** Logado agora (pode sincronizar). */
  active: boolean
}

const STORAGE_KEY = 'cg.session'
/** Restos da época do Google Sheets. */
const LEGACY_KEYS = ['cg.sheets', 'cg.people']

const EMPTY: LocalSession = { user: null, active: false }

export const sessionChanges = createEmitter<LocalSession>()

function isUser(v: unknown): v is SessionUser {
  const u = v as SessionUser
  return (
    !!u &&
    typeof u.id === 'string' &&
    !!u.id &&
    typeof u.name === 'string' &&
    typeof u.email === 'string' &&
    (u.role === 'admin' || u.role === 'member')
  )
}

let cache: LocalSession | null = null

export function loadSession(): LocalSession {
  if (cache) return cache
  try {
    for (const key of LEGACY_KEYS) localStorage.removeItem(key)
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<LocalSession> | null
    const user = isUser(parsed?.user) ? parsed.user : null
    cache = { user, active: !!user && parsed?.active === true }
  } catch {
    cache = EMPTY
  }
  return cache
}

export function saveSession(next: LocalSession): void {
  cache = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* modo privado sem storage: vale só nesta aba */
  }
  sessionChanges.emit(next)
}

export function isSignedIn(s: LocalSession = loadSession()): s is LocalSession & { user: SessionUser } {
  return s.active && !!s.user
}

export function isAdmin(s: LocalSession = loadSession()): boolean {
  return isSignedIn(s) && s.user.role === 'admin'
}

/** Id de quem usa este aparelho ('' sem conta). */
export function currentUserId(): string {
  return loadSession().user?.id ?? ''
}

/** Sessão recusada ou encerrada: os dados ficam, falta entrar de novo. */
export function markSignedOut(): void {
  const s = loadSession()
  if (s.active) saveSession({ ...s, active: false })
}

/** Nome/papel atualizados no servidor. */
export function updateSessionUser(patch: Partial<Omit<SessionUser, 'id'>>): void {
  const s = loadSession()
  if (!s.user) return
  const user = { ...s.user, ...patch }
  if (JSON.stringify(user) !== JSON.stringify(s.user)) saveSession({ ...s, user })
}

function subscribe(listener: () => void) {
  return sessionChanges.on(() => listener())
}

/** Sessão para a interface (re-renderiza ao entrar, sair ou mudar o nome). */
export function useSession(): LocalSession {
  return useSyncExternalStore(subscribe, loadSession, loadSession)
}

/** Primeiro nome, para saudações e etiquetas curtas. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}

/** Iniciais para o avatar ("Ana Clara" → "AC", "Gustavo" → "G"). */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = [...parts[0]][0] ?? ''
  const last = parts.length > 1 ? ([...parts[parts.length - 1]][0] ?? '') : ''
  return (first + last).toLocaleUpperCase('pt-BR')
}

/** Para testes. */
export function __resetSession(): void {
  cache = null
}
