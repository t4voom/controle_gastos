/**
 * Cliente HTTP do Apps Script.
 *
 * CORS: o Apps Script não responde a preflight (OPTIONS). Por isso:
 *   • GET sem cabeçalhos customizados;
 *   • POST com Content-Type text/plain e o JSON no corpo ("simple request").
 * O Google redireciona para script.googleusercontent.com — o fetch segue sozinho.
 */
import type { TableName, TableRecordMap } from '@/domain/types'
import { checkWebAppUrl, type SheetsConfig } from './config'

export const API_VERSION = 1
const TIMEOUT_MS = 30_000

export type SyncErrorCode =
  | 'OFFLINE'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'BAD_URL'
  | 'NOT_API'
  | 'UNAUTHORIZED'
  | 'NO_TOKEN_CONFIGURED'
  | 'BUSY'
  | 'VERSION'
  | 'SERVER'

const MESSAGES: Record<SyncErrorCode, string> = {
  OFFLINE: 'Sem internet. Seus lançamentos estão salvos no aparelho e serão enviados quando a conexão voltar.',
  TIMEOUT: 'A planilha demorou demais para responder. Tente de novo em instantes.',
  NETWORK:
    'Não foi possível falar com o Apps Script. Confira se a URL está certa, se o Web App foi publicado com acesso para "Qualquer pessoa" e se o script ou a planilha não foram apagados.',
  BAD_URL: 'URL inválida. Ela deve começar com https://script.google.com/macros/s/ e terminar com /exec.',
  NOT_API:
    'A URL respondeu, mas não é a API do app. O script pode ter sido apagado ou a implantação arquivada. Publique de novo e cole a nova URL.',
  UNAUTHORIZED: 'Token inválido. Ele precisa ser idêntico à propriedade TOKEN do Apps Script.',
  NO_TOKEN_CONFIGURED:
    'O script ainda não tem token. No Apps Script, abra Configurações do projeto › Propriedades do script e crie a propriedade TOKEN.',
  BUSY: 'A planilha está ocupada com outra sincronização. Tentando de novo em instantes.',
  VERSION: 'O script da planilha está desatualizado. Cole o Code.gs mais recente e publique uma nova versão.',
  SERVER: 'O script retornou um erro.',
}

export class SyncError extends Error {
  readonly code: SyncErrorCode

  constructor(code: SyncErrorCode, detail?: string) {
    super(detail && code === 'SERVER' ? `${MESSAGES.SERVER} ${detail}` : MESSAGES[code])
    this.name = 'SyncError'
    this.code = code
  }
  /** Erros que se resolvem sozinhos (não precisam de ação da pessoa). */
  get transient() {
    return this.code === 'OFFLINE' || this.code === 'TIMEOUT' || this.code === 'BUSY'
  }
}

export type ChangeSet = { [T in TableName]?: TableRecordMap[T][] }

export interface PingResult {
  serverTime: string
  spreadsheetName: string
  timeZone: string
  counts: Record<TableName, number>
}

export interface PullResult {
  serverTime: string
  data: { [T in TableName]?: unknown[] }
}

export interface PushResult {
  serverTime: string
  result: { applied: number; skipped: number; invalid: number }
}

interface ApiEnvelope {
  ok: boolean
  apiVersion?: number
  error?: { code: string; message: string }
}

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false

async function request<T>(config: SheetsConfig, init: { query?: Record<string, string>; body?: unknown }): Promise<T> {
  if (checkWebAppUrl(config.url)) throw new SyncError('BAD_URL')
  if (!isOnline()) throw new SyncError('OFFLINE')

  const url = new URL(config.url.trim())
  if (init.query) for (const [k, v] of Object.entries(init.query)) url.searchParams.set(k, v)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(url.toString(), {
      method: init.body ? 'POST' : 'GET',
      redirect: 'follow',
      cache: 'no-store',
      signal: controller.signal,
      ...(init.body
        ? { headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(init.body) }
        : {}),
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
  if (!json.ok) {
    const code = json.error?.code
    if (code === 'UNAUTHORIZED' || code === 'NO_TOKEN_CONFIGURED' || code === 'BUSY') throw new SyncError(code)
    throw new SyncError('SERVER', json.error?.message)
  }
  if (json.apiVersion !== undefined && json.apiVersion < API_VERSION) throw new SyncError('VERSION')
  return json
}

export function ping(config: SheetsConfig): Promise<PingResult> {
  return request<PingResult>(config, { query: { action: 'ping', token: config.token } })
}

export function pull(config: SheetsConfig, since?: string): Promise<PullResult> {
  return request<PullResult>(config, { query: { action: 'pull', token: config.token, ...(since ? { since } : {}) } })
}

export function push(config: SheetsConfig, changes: ChangeSet): Promise<PushResult> {
  return request<PushResult>(config, { body: { token: config.token, action: 'push', changes } })
}
