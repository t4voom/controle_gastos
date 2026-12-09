/**
 * Cliente HTTP do Apps Script.
 *
 * CORS: o Apps Script não responde a preflight (OPTIONS). Por isso tudo vai
 * por POST com Content-Type text/plain e o JSON no corpo ("simple request").
 * O Google redireciona para script.googleusercontent.com — o fetch segue sozinho.
 * A sessão viaja no corpo (nunca na URL, que pode parar em logs).
 */
import type { TableName, TableRecordMap } from '@/domain/types'
import { checkWebAppUrl, renewSession, type Role, type SessionUser, type SheetsConfig } from './config'

export const API_VERSION = 2
const TIMEOUT_MS = 30_000

/** Erros detectados no próprio app (mensagem local). */
type ClientErrorCode = 'OFFLINE' | 'TIMEOUT' | 'NETWORK' | 'BAD_URL' | 'NOT_API' | 'UNAUTHORIZED' | 'BUSY' | 'VERSION' | 'SERVER'

/** Erros de conta vindos do script (a mensagem, em português, vem dele). */
export type AuthErrorCode =
  | 'BAD_REQUEST'
  | 'BAD_LOGIN'
  | 'TOO_MANY_ATTEMPTS'
  | 'NO_SETUP_KEY'
  | 'BAD_SETUP_KEY'
  | 'ALREADY_SETUP'
  | 'NOT_SETUP'
  | 'INVITE_INVALID'
  | 'EMAIL_TAKEN'
  | 'WEAK_PASSWORD'
  | 'FORBIDDEN'
  | 'NO_ACCOUNT'
  | 'NOT_FOUND'
  | 'TOO_MANY_PEOPLE'
  | 'TOO_MANY_INVITES'

export type SyncErrorCode = ClientErrorCode | AuthErrorCode

const AUTH_CODES = new Set<string>([
  'BAD_REQUEST',
  'BAD_LOGIN',
  'TOO_MANY_ATTEMPTS',
  'NO_SETUP_KEY',
  'BAD_SETUP_KEY',
  'ALREADY_SETUP',
  'NOT_SETUP',
  'INVITE_INVALID',
  'EMAIL_TAKEN',
  'WEAK_PASSWORD',
  'FORBIDDEN',
  'NO_ACCOUNT',
  'NOT_FOUND',
  'TOO_MANY_PEOPLE',
  'TOO_MANY_INVITES',
])

const MESSAGES: Record<ClientErrorCode, string> = {
  OFFLINE: 'Sem internet. Seus lançamentos estão salvos no aparelho e serão enviados quando a conexão voltar.',
  TIMEOUT: 'A planilha demorou demais para responder. Tente de novo em instantes.',
  NETWORK:
    'Não foi possível falar com o Apps Script. Confira se a URL está certa, se o Web App foi publicado com acesso para "Qualquer pessoa" e se o script ou a planilha não foram apagados.',
  BAD_URL: 'URL inválida. Ela deve começar com https://script.google.com/macros/s/ e terminar com /exec.',
  NOT_API:
    'A URL respondeu, mas não é a API do app. O script pode ter sido apagado ou a implantação arquivada. Publique de novo e cole a nova URL.',
  UNAUTHORIZED: 'Sua sessão expirou. Entre de novo para continuar sincronizando.',
  BUSY: 'A planilha está ocupada com outra sincronização. Tentando de novo em instantes.',
  VERSION: 'O script da planilha está desatualizado. Cole o Code.gs mais recente e publique uma nova versão.',
  SERVER: 'O script retornou um erro.',
}

export class SyncError extends Error {
  readonly code: SyncErrorCode

  constructor(code: SyncErrorCode, detail?: string) {
    const message = AUTH_CODES.has(code)
      ? detail || MESSAGES.SERVER
      : detail && code === 'SERVER'
        ? `${MESSAGES.SERVER} ${detail}`
        : MESSAGES[code as ClientErrorCode]
    super(message)
    this.name = 'SyncError'
    this.code = code
  }
  /** Erros que se resolvem sozinhos (não precisam de ação da pessoa). */
  get transient() {
    return this.code === 'OFFLINE' || this.code === 'TIMEOUT' || this.code === 'BUSY'
  }
}

/* ── Tipos das respostas ──────────────────────────────────── */

export type ChangeSet = { [T in TableName]?: TableRecordMap[T][] }

export interface Person {
  id: string
  name: string
  role: Role
  removed: boolean
  /** Só aparece para o dono (e para a própria pessoa). */
  email?: string
}

export interface PendingInvite {
  id: string
  kind: 'invite' | 'reset'
  createdAt: string
  expiresAt: string
  /** Para links de redefinir senha: de quem é a conta. */
  name: string
}

export interface StatusResult {
  app: string
  spreadsheetName: string
  needsSetup: boolean
  setupKeyReady: boolean
}

export interface AuthResult {
  session: string
  user: SessionUser
  people: Person[]
}

export interface InviteInfo {
  kind: 'invite' | 'reset'
  invitedBy: string
  spreadsheetName: string
  expiresAt: string
  name?: string
  email?: string
}

export interface PingResult {
  serverTime: string
  spreadsheetName: string
  timeZone: string
  counts: Record<TableName, number>
  user: SessionUser
}

export interface PullResult {
  serverTime: string
  data: { [T in TableName]?: unknown[] }
  people?: Person[]
}

export interface PushResult {
  serverTime: string
  result: { applied: number; skipped: number; invalid: number }
}

export interface PeopleResult {
  people: Person[]
  invites?: PendingInvite[]
}

export interface InviteResult {
  code: string
  expiresAt: string
  invites: PendingInvite[]
}

interface ApiEnvelope {
  ok: boolean
  apiVersion?: number
  session?: string
  error?: { code: string; message: string }
}

/* ── Requisição ───────────────────────────────────────────── */

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false

async function request<T>(url: string, body: Record<string, unknown>): Promise<T> {
  if (checkWebAppUrl(url)) throw new SyncError('BAD_URL')
  if (!isOnline()) throw new SyncError('OFFLINE')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(url.trim(), {
      method: 'POST',
      redirect: 'follow',
      cache: 'no-store',
      signal: controller.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    })
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw new SyncError('TIMEOUT')
    throw new SyncError(isOnline() ? 'NETWORK' : 'OFFLINE')
  } finally {
    clearTimeout(timer)
  }

  const text = await response.text().catch(() => '')
  let json: ApiEnvelope & T
  try {
    json = JSON.parse(text)
  } catch {
    throw new SyncError('NOT_API')
  }
  if (!json || typeof json !== 'object' || typeof json.ok !== 'boolean') throw new SyncError('NOT_API')
  // Script antigo (sem contas) recusa tudo: o problema real é a versão.
  if (json.apiVersion === undefined || json.apiVersion < API_VERSION) throw new SyncError('VERSION')
  if (!json.ok) {
    const code = json.error?.code ?? ''
    if (code === 'UNAUTHORIZED' || code === 'BUSY') throw new SyncError(code)
    if (AUTH_CODES.has(code)) throw new SyncError(code as AuthErrorCode, json.error?.message)
    throw new SyncError('SERVER', json.error?.message)
  }
  return json
}

/** Chamada com sessão: guarda a sessão renovada que o script devolver. */
async function authed<T>(config: SheetsConfig, action: string, extra: Record<string, unknown> = {}): Promise<T> {
  const out = await request<T & { session?: string }>(config.url, { ...extra, action, session: config.session })
  if (typeof out.session === 'string' && out.session) renewSession(out.session)
  return out
}

/* ── Público (sem sessão) ─────────────────────────────────── */

export function status(url: string): Promise<StatusResult> {
  return request<StatusResult>(url, { action: 'status' })
}

export function setupOwner(url: string, data: { setupKey: string; name: string; email: string; password: string }): Promise<AuthResult> {
  return request<AuthResult>(url, { action: 'auth.setup', ...data })
}

export function login(url: string, data: { email: string; password: string }): Promise<AuthResult> {
  return request<AuthResult>(url, { action: 'auth.login', ...data })
}

export function inviteInfo(url: string, code: string): Promise<InviteInfo> {
  return request<InviteInfo>(url, { action: 'auth.inviteInfo', code })
}

export function acceptInvite(url: string, data: { code: string; name?: string; email?: string; password: string }): Promise<AuthResult> {
  return request<AuthResult>(url, { action: 'auth.accept', ...data })
}

export function recoverAccount(url: string, data: { setupKey: string; email: string; password: string }): Promise<AuthResult> {
  return request<AuthResult>(url, { action: 'auth.recover', ...data })
}

/* ── Com sessão ───────────────────────────────────────────── */

export function ping(config: SheetsConfig): Promise<PingResult> {
  return authed<PingResult>(config, 'ping')
}

export function pull(config: SheetsConfig, since?: string): Promise<PullResult> {
  return authed<PullResult>(config, 'pull', since ? { since } : {})
}

export function push(config: SheetsConfig, changes: ChangeSet): Promise<PushResult> {
  return authed<PushResult>(config, 'push', { changes })
}

export function changePassword(config: SheetsConfig, current: string, password: string): Promise<AuthResult> {
  return authed<AuthResult>(config, 'auth.changePassword', { current, password })
}

export function listPeople(config: SheetsConfig): Promise<PeopleResult> {
  return authed<PeopleResult>(config, 'people.list')
}

export function createInvite(config: SheetsConfig): Promise<InviteResult> {
  return authed<InviteResult>(config, 'people.invite')
}

export function createResetLink(config: SheetsConfig, userId: string): Promise<InviteResult> {
  return authed<InviteResult>(config, 'people.resetLink', { userId })
}

export function removePerson(config: SheetsConfig, userId: string): Promise<PeopleResult> {
  return authed<PeopleResult>(config, 'people.remove', { userId })
}

export function cancelInvite(config: SheetsConfig, id: string): Promise<PeopleResult> {
  return authed<PeopleResult>(config, 'people.cancelInvite', { id })
}
