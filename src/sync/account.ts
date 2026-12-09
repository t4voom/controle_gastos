/**
 * Entrar e sair da conta da planilha neste aparelho.
 */
import { adoptStartBalance, wipeLocalData } from '@/db/mutations'
import type { AuthResult } from './api'
import { loadConfig, saveConfig } from './config'
import { savePeople } from './people'

export interface StartSessionOptions {
  /** Apagar os dados deste aparelho antes (em vez de enviá-los para a planilha). */
  discardLocal?: boolean
}

/** Entrou (conta nova, login ou convite): guarda a sessão e já sincroniza. */
export async function startSession(url: string, auth: AuthResult, opts: StartSessionOptions = {}): Promise<void> {
  if (opts.discardLocal) await wipeLocalData()
  else await adoptStartBalance(auth.user.id)
  savePeople(auth.people)
  saveConfig({ url: url.trim(), session: auth.session, user: auth.user })
}

/**
 * Sai da conta: apaga os dados deste aparelho (a planilha não muda). A URL
 * e o e-mail ficam guardados para facilitar entrar de novo.
 */
export async function signOut(): Promise<void> {
  const config = loadConfig()
  await wipeLocalData()
  savePeople([])
  if (config) saveConfig({ ...config, session: '' })
}

/** Esquece a planilha deste aparelho (para conectar outra). Os dados ficam. */
export function forgetSpreadsheet(): void {
  savePeople([])
  saveConfig(null)
}
