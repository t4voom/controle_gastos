/**
 * Configuração da conexão com o Google Sheets. Fica SÓ neste aparelho
 * (localStorage) — nunca vai para o repositório nem para a planilha.
 */
import { createEmitter } from '@/lib/events'

export interface SheetsConfig {
  url: string
  token: string
}

const STORAGE_KEY = 'cg.sheets'

export const configChanges = createEmitter<SheetsConfig | null>()

export function loadConfig(): SheetsConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SheetsConfig>
    if (typeof parsed.url === 'string' && typeof parsed.token === 'string' && parsed.url && parsed.token) {
      return { url: parsed.url, token: parsed.token }
    }
  } catch {
    // localStorage indisponível ou JSON corrompido
  }
  return null
}

export function saveConfig(config: SheetsConfig | null): void {
  if (config) localStorage.setItem(STORAGE_KEY, JSON.stringify({ url: config.url.trim(), token: config.token.trim() }))
  else localStorage.removeItem(STORAGE_KEY)
  configChanges.emit(config)
}

export type UrlProblem = 'empty' | 'dev' | 'format' | null

/** Confere se a URL é de um Web App publicado (termina em /exec). */
export function checkWebAppUrl(url: string): UrlProblem {
  const u = url.trim()
  if (!u) return 'empty'
  if (/^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/dev\/?$/.test(u)) return 'dev'
  if (!/^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec\/?$/.test(u)) return 'format'
  return null
}

export const URL_PROBLEM_MESSAGES: Record<Exclude<UrlProblem, null>, string> = {
  empty: 'Cole a URL do Web App.',
  dev: 'Essa é a URL de teste (/dev). Use a URL da implantação, que termina em /exec.',
  format: 'A URL deve começar com https://script.google.com/macros/s/ e terminar com /exec.',
}

/** Gera um token aleatório forte (para colar nas Propriedades do Script). */
export function generateToken(length = 40): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('')
}
