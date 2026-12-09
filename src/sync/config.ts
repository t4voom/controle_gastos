/**
 * Conexão com a planilha: URL do Web App + sessão da pessoa que entrou.
 *
 * A URL vem da configuração do deploy (VITE_SHEETS_URL, um "secret" do
 * GitHub: nunca fica no código). Com ela o app é de uma planilha só e pede
 * apenas e-mail e senha. Sem ela, cada aparelho informa a URL uma vez.
 *
 * A sessão fica só neste aparelho (localStorage). A senha não é guardada:
 * só a sessão assinada pelo script.
 */
import { createEmitter } from '@/lib/events'

export type Role = 'owner' | 'member'

export interface SessionUser {
  id: string
  name: string
  email: string
  role: Role
}

export interface SheetsConfig {
  url: string
  /** Sessão emitida pelo Apps Script. Vazia = precisa entrar de novo. */
  session: string
  /** Última pessoa que entrou neste aparelho (mantida ao sair, para preencher o e-mail). */
  user: SessionUser | null
}

const STORAGE_KEY = 'cg.sheets'

export const configChanges = createEmitter<SheetsConfig | null>()

function isUser(v: unknown): v is SessionUser {
  const u = v as SessionUser
  return !!u && typeof u.id === 'string' && typeof u.name === 'string' && typeof u.email === 'string' && (u.role === 'owner' || u.role === 'member')
}

export function loadConfig(): SheetsConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SheetsConfig>
    // Com planilha fixa, ela vale sempre (mesmo que o aparelho tenha outra guardada).
    const url = fixedUrl || (typeof parsed.url === 'string' ? parsed.url : '')
    if (!url) return null
    // Formato antigo ({url, token}): continua com a URL, mas precisa entrar.
    return {
      url,
      session: typeof parsed.session === 'string' ? parsed.session : '',
      user: isUser(parsed.user) ? parsed.user : null,
    }
  } catch {
    // localStorage indisponível ou JSON corrompido
  }
  return null
}

function write(config: SheetsConfig | null) {
  if (config) localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...config, url: config.url.trim() }))
  else localStorage.removeItem(STORAGE_KEY)
}

export function saveConfig(config: SheetsConfig | null): void {
  write(config)
  configChanges.emit(config)
}

/** Conectado e com sessão (pode sincronizar). */
export function isSignedIn(config: SheetsConfig | null): config is SheetsConfig & { user: SessionUser } {
  return !!config && !!config.session && !!config.user
}

/** Id de quem usa este aparelho (vazio sem conta). Vale mesmo com a sessão expirada. */
export function currentUserId(): string {
  return loadConfig()?.user?.id ?? ''
}

/** O script renovou a sessão: guarda sem disparar nova sincronização. */
export function renewSession(session: string): void {
  const config = loadConfig()
  if (config && config.session && config.session !== session) write({ ...config, session })
}

/** Sessão recusada (expirou, senha trocada, acesso removido): mantém dados e URL. */
export function dropSession(): void {
  const config = loadConfig()
  if (config?.session) saveConfig({ ...config, session: '' })
}

export type UrlProblem = 'empty' | 'dev' | 'format' | null

const WEB_APP_RE = /https:\/\/script\.google\.com\/(?:a\/macros\/[^/\s]+|macros)\/s\/[\w-]+\/(?:exec|dev)/

/** Confere se a URL é de um Web App publicado (termina em /exec). */
export function checkWebAppUrl(url: string): UrlProblem {
  const u = url.trim()
  if (!u) return 'empty'
  if (/^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/dev\/?$/.test(u)) return 'dev'
  if (!/^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec\/?$/.test(u)) return 'format'
  return null
}

/**
 * Aceita a URL do Web App ou um link do app que a contenha (convite ou
 * "link para entrar"): devolve só a URL do Web App.
 */
export function extractWebAppUrl(input: string): string {
  const text = input.trim()
  let decoded = text
  try {
    decoded = decodeURIComponent(text)
  } catch {
    /* texto com % solto: usa como está */
  }
  return decoded.match(WEB_APP_RE)?.[0] ?? text
}

export const URL_PROBLEM_MESSAGES: Record<Exclude<UrlProblem, null>, string> = {
  empty: 'Cole a URL do Web App.',
  dev: 'Essa é a URL de teste (/dev). Use a URL da implantação, que termina em /exec.',
  format: 'A URL deve começar com https://script.google.com/macros/s/ e terminar com /exec.',
}

/** Link do app que já abre a tela certa com a URL da planilha preenchida. */
export function appLink(route: 'entrar' | 'convite', params: Record<string, string>, base = `${location.origin}${location.pathname}`): string {
  return `${base}#/${route}?${new URLSearchParams(params).toString()}`
}

/* ── Planilha fixa ──────────────────────────────────────── */

function readFixedUrl(raw: unknown): string {
  const url = typeof raw === 'string' ? extractWebAppUrl(raw) : ''
  return url && !checkWebAppUrl(url) ? url : ''
}

let fixedUrl = readFixedUrl(import.meta.env.VITE_SHEETS_URL)

/** URL da planilha do app, definida no deploy ('' se cada aparelho informa a sua). */
export function fixedSheetsUrl(): string {
  return fixedUrl
}

/** Para testes. */
export function __setFixedSheetsUrl(url: string): void {
  fixedUrl = readFixedUrl(url)
}
