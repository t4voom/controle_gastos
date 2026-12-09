/**
 * Conta no Supabase: entrar, criar conta (administrador ou convite),
 * recuperar senha, sair e as funções de quem administra.
 */
import type { Session, User } from '@supabase/supabase-js'
import { wipeLocalData } from '@/db/mutations'
import { createEmitter } from '@/lib/events'
import { SyncError, toSyncError } from './errors'
import { loadSession, markSignedOut, saveSession, updateSessionUser, type Role, type SessionUser } from './session'
import { getClient, supabaseConfigured } from './supabase'

/* ── Entrar ──────────────────────────────────────────────── */

function cleanEmail(email: string): string {
  return email.trim().toLowerCase()
}

async function profileOf(user: User): Promise<SessionUser> {
  const { data, error } = await getClient().from('profiles').select('name, email, role').eq('id', user.id).maybeSingle()
  if (error) throw toSyncError(error)
  // Sem perfil: a conta foi criada fora do app (painel) ou removida.
  if (!data) {
    await getClient().auth.signOut({ scope: 'local' })
    throw new SyncError('INVITE_INVALID')
  }
  return {
    id: user.id,
    name: String(data.name ?? '') || String(user.user_metadata?.name ?? ''),
    email: String(data.email ?? '') || user.email || '',
    role: (data.role === 'admin' ? 'admin' : 'member') as Role,
  }
}

/**
 * Começa a usar a conta neste aparelho. Se antes era outra pessoa, apaga os
 * dados locais primeiro: os dados de contas diferentes nunca se misturam.
 */
export async function startSession(user: SessionUser): Promise<void> {
  const before = loadSession().user
  if (before?.id !== user.id) await wipeLocalData()
  saveSession({ user, active: true })
}

async function finish(session: Session | null): Promise<SessionUser> {
  if (!session) throw new SyncError('EMAIL_NOT_CONFIRMED')
  const user = await profileOf(session.user)
  await startSession(user)
  return user
}

export async function signIn(email: string, password: string): Promise<SessionUser> {
  try {
    const { data, error } = await getClient().auth.signInWithPassword({ email: cleanEmail(email), password })
    if (error) throw error
    return await finish(data.session)
  } catch (err) {
    throw toSyncError(err)
  }
}

export interface AppStatus {
  needsSetup: boolean
  maxUsers: number
}

/** Público: o app ainda não tem administrador? */
export async function appStatus(): Promise<AppStatus> {
  const { data, error } = await getClient().rpc('app_status')
  if (error) throw toSyncError(error)
  const d = (data ?? {}) as Partial<AppStatus>
  return { needsSetup: d.needsSetup === true, maxUsers: Number(d.maxUsers) || 10 }
}

interface NewAccount {
  name: string
  email: string
  password: string
}

/** O banco recusou criar a conta (o trigger do schema.sql). */
function isSignupBlocked(err: unknown): boolean {
  const e = err as { code?: string; message?: string; status?: number }
  return e?.code === 'unexpected_failure' || /Database error saving new user/i.test(e?.message ?? '') || e?.status === 500
}

async function signUp(account: NewAccount, extra: Record<string, string>, blocked: SyncErrorCodeFor): Promise<SessionUser> {
  try {
    const { data, error } = await getClient().auth.signUp({
      email: cleanEmail(account.email),
      password: account.password,
      options: { data: { name: account.name.trim(), ...extra } },
    })
    if (error) throw isSignupBlocked(error) ? new SyncError(blocked) : error
    // E-mail que já tinha conta: o Supabase finge sucesso sem sessão nem identidades.
    if (data.user && !data.session && data.user.identities?.length === 0) throw new SyncError('EMAIL_TAKEN')
    return await finish(data.session)
  } catch (err) {
    throw toSyncError(err)
  }
}

type SyncErrorCodeFor = 'NOT_ADMIN_EMAIL' | 'INVITE_INVALID'

/** Primeira conta do app: só com o e-mail colocado no schema.sql. */
export async function createAdmin(account: NewAccount): Promise<SessionUser> {
  const status = await appStatus().catch((err: unknown) => {
    throw toSyncError(err)
  })
  if (!status.needsSetup) throw new SyncError('ALREADY_SETUP')
  return signUp(account, {}, 'NOT_ADMIN_EMAIL')
}

export type InviteStatus = 'ok' | 'invalid' | 'used' | 'expired' | 'full'

export interface InviteInfo {
  status: InviteStatus
  expiresAt?: string
}

export async function inviteInfo(code: string): Promise<InviteInfo> {
  const { data, error } = await getClient().rpc('invite_info', { code: code.trim() })
  if (error) throw toSyncError(error)
  const d = (data ?? {}) as Partial<InviteInfo>
  const status = (['ok', 'invalid', 'used', 'expired', 'full'] as const).includes(d.status as InviteStatus)
    ? (d.status as InviteStatus)
    : 'invalid'
  return { status, expiresAt: typeof d.expiresAt === 'string' ? d.expiresAt : undefined }
}

export async function acceptInvite(code: string, account: NewAccount): Promise<SessionUser> {
  const info = await inviteInfo(code)
  if (info.status === 'full') throw new SyncError('TOO_MANY_PEOPLE')
  if (info.status !== 'ok') throw new SyncError('INVITE_INVALID')
  return signUp(account, { invite_code: code.trim() }, 'INVITE_INVALID')
}

/* ── Senha ───────────────────────────────────────────────── */

/** Endereço do app, para onde o link do e-mail volta. */
export function appBaseUrl(): string {
  return `${location.origin}${location.pathname}`
}

/** Manda o e-mail com o código (e o link) para criar uma nova senha. */
export async function sendPasswordReset(email: string): Promise<void> {
  const { error } = await getClient().auth.resetPasswordForEmail(cleanEmail(email), { redirectTo: appBaseUrl() })
  if (error) throw toSyncError(error)
}

/** Confere o código de 6 dígitos do e-mail; deixa a pessoa logada para trocar a senha. */
export async function verifyResetCode(email: string, code: string): Promise<void> {
  const { data, error } = await getClient().auth.verifyOtp({
    email: cleanEmail(email),
    token: code.replace(/\s+/g, ''),
    type: 'recovery',
  })
  if (error) throw toSyncError(error.status === 403 || error.status === 400 ? new SyncError('BAD_CODE') : error)
  if (!data.session) throw new SyncError('BAD_CODE')
}

/** Define a nova senha (depois do código ou do link do e-mail) e entra. */
export async function setNewPassword(password: string): Promise<SessionUser> {
  try {
    const sb = getClient()
    const { data, error } = await sb.auth.updateUser({ password })
    if (error) throw error
    const { data: s } = await sb.auth.getSession()
    if (!s.session) throw new SyncError('UNAUTHORIZED')
    const user = await profileOf(data.user ?? s.session.user)
    await startSession(user)
    return user
  } catch (err) {
    throw toSyncError(err)
  }
}

/** Logado: confere a senha atual e troca. */
export async function changePassword(current: string, next: string): Promise<void> {
  const email = loadSession().user?.email
  if (!email) throw new SyncError('UNAUTHORIZED')
  const sb = getClient()
  const check = await sb.auth.signInWithPassword({ email, password: current })
  if (check.error) throw toSyncError(check.error)
  const { error } = await sb.auth.updateUser({ password: next })
  if (error) throw toSyncError(error)
  // Desconecta os outros aparelhos desta conta (eles pedem a senha nova).
  await sb.auth.signOut({ scope: 'others' }).catch(() => {})
}

/* ── Perfil e saída ──────────────────────────────────────── */

export async function setMyName(name: string): Promise<void> {
  const { error } = await getClient().rpc('set_my_name', { new_name: name.trim() })
  if (error) throw toSyncError(error)
  updateSessionUser({ name: name.trim() })
}

/** Sai da conta e apaga os dados deste aparelho (o servidor não muda). */
export async function signOut(): Promise<void> {
  try {
    // 'local' funciona mesmo offline: só esquece os tokens deste aparelho.
    if (supabaseConfigured()) await getClient().auth.signOut({ scope: 'local' })
  } catch {
    /* sem rede ou já sem sessão: segue saindo */
  }
  await wipeLocalData()
  markSignedOut()
}

/* ── Eventos do Supabase (link do e-mail, sessão revogada) ── */

/** O link de "esqueci a senha" foi aberto: mostrar a tela de nova senha. */
export const passwordRecovery = createEmitter()
let recoveryPending = false

export function consumePasswordRecovery(): boolean {
  const was = recoveryPending
  recoveryPending = false
  return was
}

let watching = false

/** Tira o ?code=… da barra de endereço (sem recarregar). */
function stripCode(): boolean {
  if (typeof location === 'undefined') return false
  const url = new URL(location.href)
  if (!url.searchParams.has('code')) return false
  url.searchParams.delete('code')
  history.replaceState(history.state, '', url.toString())
  return true
}

/**
 * Depois que o Supabase leu a URL: sobrou um ?code= que ele não aceitou?
 * (Link de nova senha aberto em outro navegador ou já usado.)
 */
export async function takeStaleResetLink(): Promise<boolean> {
  if (!supabaseConfigured() || !new URLSearchParams(location.search).has('code')) return false
  await getClient()
    .auth.getSession()
    .catch(() => null)
  return stripCode()
}

/** Liga os avisos do Supabase. Chamar o quanto antes (lê o link do e-mail). */
export function watchAuth(): void {
  if (watching || !supabaseConfigured()) return
  watching = true
  getClient().auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      stripCode()
      recoveryPending = true
      passwordRecovery.emit()
    } else if (event === 'SIGNED_OUT') {
      // Sessão encerrada no servidor (senha trocada em outro aparelho, conta removida).
      markSignedOut()
    }
  })
}

/* ── Administração (só quem administra) ──────────────────── */

export interface Person {
  id: string
  name: string
  email: string
  role: Role
  createdAt: string
  lastSignInAt: string | null
}

export interface PendingInvite {
  id: string
  createdAt: string
  expiresAt: string
}

export interface PeopleList {
  maxUsers: number
  people: Person[]
  invites: PendingInvite[]
}

export async function listPeople(): Promise<PeopleList> {
  const { data, error } = await getClient().rpc('list_people')
  if (error) throw toSyncError(error)
  const d = (data ?? {}) as Partial<PeopleList>
  return {
    maxUsers: Number(d.maxUsers) || 10,
    people: Array.isArray(d.people) ? d.people : [],
    invites: Array.isArray(d.invites) ? d.invites : [],
  }
}

export interface CreatedInvite {
  id: string
  code: string
  expiresAt: string
}

export async function createInvite(): Promise<CreatedInvite> {
  const { data, error } = await getClient().rpc('create_invite')
  if (error) throw toSyncError(error)
  return data as CreatedInvite
}

export async function removePerson(id: string): Promise<void> {
  const { error } = await getClient().rpc('remove_person', { person: id })
  if (error) throw toSyncError(error)
}

export async function cancelInvite(id: string): Promise<void> {
  const { error } = await getClient().rpc('cancel_invite', { invite: id })
  if (error) throw toSyncError(error)
}

/** Link do convite: abre a tela de criar conta com o código preenchido. */
export function inviteLink(code: string, base = appBaseUrl()): string {
  return `${base}#/convite?${new URLSearchParams({ c: code }).toString()}`
}
