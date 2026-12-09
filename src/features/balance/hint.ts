/** "Agora não" no convite para informar o saldo (só neste aparelho). */
const KEY = 'cg.dicaSaldo'

export function isBalanceHintDismissed(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function dismissBalanceHint(): void {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    /* ignore */
  }
}
