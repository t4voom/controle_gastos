/**
 * Erros de conta e sincronização, com mensagem pronta (em português) para
 * mostrar na tela. Tudo que vem do Supabase passa por `toSyncError`.
 */

export type SyncErrorCode =
  | 'OFFLINE'
  | 'NETWORK'
  | 'NOT_CONFIGURED'
  | 'SCHEMA_MISSING'
  | 'UNAUTHORIZED'
  | 'SERVER'
  | 'BAD_LOGIN'
  | 'EMAIL_NOT_CONFIRMED'
  | 'EMAIL_TAKEN'
  | 'WEAK_PASSWORD'
  | 'SAME_PASSWORD'
  | 'TOO_MANY_ATTEMPTS'
  | 'BAD_CODE'
  | 'INVITE_INVALID'
  | 'NOT_ADMIN_EMAIL'
  | 'ALREADY_SETUP'
  | 'TOO_MANY_PEOPLE'
  | 'FORBIDDEN'
  | 'CANNOT_REMOVE_SELF'

const MESSAGES: Record<SyncErrorCode, string> = {
  OFFLINE: 'Sem internet. Seus lançamentos estão salvos no aparelho e serão enviados quando a conexão voltar.',
  NETWORK: 'Não foi possível falar com o servidor. Tente de novo em instantes.',
  NOT_CONFIGURED: 'O app ainda não foi ligado ao Supabase (faltam as chaves no deploy).',
  SCHEMA_MISSING: 'O banco do Supabase ainda não foi preparado. Rode o supabase/schema.sql no SQL Editor.',
  UNAUTHORIZED: 'Sua sessão expirou. Entre de novo para continuar sincronizando.',
  SERVER: 'O servidor retornou um erro.',
  BAD_LOGIN: 'E-mail ou senha incorretos.',
  EMAIL_NOT_CONFIRMED:
    'Esta conta ainda precisa confirmar o e-mail. No Supabase, desligue "Confirm email" em Authentication › Sign In / Providers.',
  EMAIL_TAKEN: 'Já existe uma conta com este e-mail. Use "Entrar".',
  WEAK_PASSWORD: 'Senha fraca. Use pelo menos 8 caracteres, misturando letras e números.',
  SAME_PASSWORD: 'A nova senha precisa ser diferente da atual.',
  TOO_MANY_ATTEMPTS: 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.',
  BAD_CODE: 'Código inválido ou vencido. Peça um novo e-mail.',
  INVITE_INVALID: 'Este convite não vale mais. Peça um novo para quem administra o app.',
  NOT_ADMIN_EMAIL: 'Use o mesmo e-mail que foi colocado no lugar de SEU_EMAIL_AQUI no schema.sql.',
  ALREADY_SETUP: 'O app já tem administrador. Entre com seu e-mail e senha ou peça um convite.',
  TOO_MANY_PEOPLE: 'O app já chegou ao limite de pessoas.',
  FORBIDDEN: 'Só quem administra o app pode fazer isso.',
  CANNOT_REMOVE_SELF: 'Você não pode remover a sua própria conta.',
}

export class SyncError extends Error {
  readonly code: SyncErrorCode

  constructor(code: SyncErrorCode, detail?: string) {
    super(code === 'SERVER' && detail ? `${MESSAGES.SERVER} ${detail}` : MESSAGES[code])
    this.name = 'SyncError'
    this.code = code
  }

  /** Vale tentar de novo sozinho mais tarde (rede). */
  get transient(): boolean {
    return this.code === 'OFFLINE' || this.code === 'NETWORK'
  }
}

/** Códigos que o SQL lança com `raise exception 'CODIGO'`. */
const SQL_CODES = new Set<SyncErrorCode>(['FORBIDDEN', 'TOO_MANY_PEOPLE', 'INVITE_INVALID', 'CANNOT_REMOVE_SELF'])

const AUTH_CODES: Record<string, SyncErrorCode> = {
  invalid_credentials: 'BAD_LOGIN',
  email_not_confirmed: 'EMAIL_NOT_CONFIRMED',
  user_already_exists: 'EMAIL_TAKEN',
  email_exists: 'EMAIL_TAKEN',
  weak_password: 'WEAK_PASSWORD',
  same_password: 'SAME_PASSWORD',
  over_request_rate_limit: 'TOO_MANY_ATTEMPTS',
  over_email_send_rate_limit: 'TOO_MANY_ATTEMPTS',
  over_sms_send_rate_limit: 'TOO_MANY_ATTEMPTS',
  otp_expired: 'BAD_CODE',
  otp_disabled: 'BAD_CODE',
  session_not_found: 'UNAUTHORIZED',
  session_expired: 'UNAUTHORIZED',
  refresh_token_not_found: 'UNAUTHORIZED',
  refresh_token_already_used: 'UNAUTHORIZED',
  user_not_found: 'UNAUTHORIZED',
  bad_jwt: 'UNAUTHORIZED',
  no_authorization: 'UNAUTHORIZED',
}

function offlineNow(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

/**
 * Converte qualquer erro (do supabase-js, do PostgREST, do fetch) num
 * SyncError com mensagem amigável.
 */
export function toSyncError(err: unknown): SyncError {
  if (err instanceof SyncError) return err
  const e = (err ?? {}) as { name?: string; code?: unknown; status?: unknown; message?: unknown }
  const message = typeof e.message === 'string' ? e.message : String(err)
  const code = typeof e.code === 'string' ? e.code : ''
  const status = typeof e.status === 'number' ? e.status : 0

  // Rede: fetch falhou, ou o supabase-js desistiu de tentar.
  if (
    e.name === 'AuthRetryableFetchError' ||
    (e.name === 'TypeError' && /fetch|network|load failed/i.test(message)) ||
    /Failed to fetch|NetworkError|Load failed|fetch failed/i.test(message)
  ) {
    return new SyncError(offlineNow() ? 'OFFLINE' : 'NETWORK')
  }

  if (AUTH_CODES[code]) return new SyncError(AUTH_CODES[code])
  for (const c of SQL_CODES) if (message.includes(c)) return new SyncError(c)

  if (/Invalid login credentials/i.test(message)) return new SyncError('BAD_LOGIN')
  if (/already registered|already exists/i.test(message)) return new SyncError('EMAIL_TAKEN')
  if (/Password should be|weak password/i.test(message)) return new SyncError('WEAK_PASSWORD')
  if (/rate limit|too many requests/i.test(message) || status === 429) return new SyncError('TOO_MANY_ATTEMPTS')
  if (/token has expired|invalid.*(otp|token)/i.test(message)) return new SyncError('BAD_CODE')

  // PostgREST: tabela ou função inexistente = schema.sql não foi rodado.
  if (code === 'PGRST202' || code === 'PGRST205' || code === '42P01' || code === '42883') return new SyncError('SCHEMA_MISSING')
  if (code === 'PGRST301' || code === 'PGRST303' || /JWT expired|invalid JWT/i.test(message) || status === 401)
    return new SyncError('UNAUTHORIZED')
  if (code === '42501') return new SyncError('FORBIDDEN')

  return new SyncError('SERVER', message)
}
