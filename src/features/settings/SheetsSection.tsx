import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, BookOpen, CheckCircle2, Copy, Eye, EyeOff, KeyRound, Link2, LoaderCircle, RefreshCw, Unplug, UploadCloud } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { SettingsRow } from '@/components/app/settings-row'
import { Card, CardTitle } from '@/components/ui/card'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { Field, Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { usePendingCount } from '@/db/hooks'
import { queueEverything } from '@/db/mutations'
import { cn } from '@/lib/cn'
import { formatTimeAgo } from '@/lib/dates'
import { SETUP_GUIDE_URL } from '@/lib/links'
import { ping, SyncError, type PingResult } from '@/sync/api'
import { checkWebAppUrl, generateToken, loadConfig, saveConfig, URL_PROBLEM_MESSAGES, type SheetsConfig } from '@/sync/config'
import { syncNow } from '@/sync/engine'
import { useSyncState } from '@/sync/useSync'

type TestState = { status: 'idle' } | { status: 'testing' } | { status: 'ok'; result: PingResult } | { status: 'error'; message: string }

const TABLE_LABELS: Record<string, string> = {
  transactions: 'lançamentos',
  categories: 'categorias',
  budgets: 'orçamentos',
  recurring: 'fixos',
}

/** Conexão com o Google Sheets: URL do Web App + token (só neste aparelho). */
export function SheetsSection() {
  const [saved, setSaved] = useState<SheetsConfig | null>(loadConfig)
  const [url, setUrl] = useState(saved?.url ?? '')
  const [token, setToken] = useState(saved?.token ?? '')
  const [reveal, setReveal] = useState(false)
  const [touched, setTouched] = useState(false)
  const [test, setTest] = useState<TestState>({ status: 'idle' })
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<'resend' | 'disconnect' | null>(null)
  const sync = useSyncState()
  const pending = usePendingCount()

  const problem = checkWebAppUrl(url)
  const urlError = touched && problem ? URL_PROBLEM_MESSAGES[problem] : null
  const tokenError = touched && !token.trim() ? 'Cole o mesmo token da propriedade TOKEN do Apps Script.' : null
  const dirty = url.trim() !== (saved?.url ?? '') || token.trim() !== (saved?.token ?? '')
  const formValid = !problem && token.trim().length > 0

  const onGenerate = async () => {
    const t = generateToken()
    setToken(t)
    setReveal(true)
    try {
      await navigator.clipboard.writeText(t)
      toast({ title: 'Token gerado e copiado', description: 'Cole no Apps Script como propriedade TOKEN.' })
    } catch {
      toast({ title: 'Token gerado', description: 'Copie e cole no Apps Script como propriedade TOKEN.' })
    }
  }

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(token)
      toast({ title: 'Token copiado' })
    } catch {
      setReveal(true)
    }
  }

  const onTest = async () => {
    setTouched(true)
    if (!formValid) return
    setTest({ status: 'testing' })
    try {
      const result = await ping({ url: url.trim(), token: token.trim() })
      setTest({ status: 'ok', result })
    } catch (e) {
      setTest({ status: 'error', message: e instanceof SyncError ? e.message : 'Erro inesperado ao testar a conexão.' })
    }
  }

  const onSave = async () => {
    setTouched(true)
    if (!formValid) return
    setBusy(true)
    const config = { url: url.trim(), token: token.trim() }
    saveConfig(config)
    setSaved(config)
    const report = await syncNow()
    setBusy(false)
    if (report.ok) toast({ title: 'Conectado à planilha', description: `${report.pushed} enviados · ${report.pulled} recebidos` })
    else toast({ title: 'Salvo, mas a sincronização falhou', description: report.error?.message, variant: 'error' })
  }

  const onSyncNow = async () => {
    setBusy(true)
    const report = await syncNow()
    setBusy(false)
    if (report.ok) toast({ title: 'Sincronizado', description: `${report.pushed} enviados · ${report.pulled} recebidos` })
    else toast({ title: 'Não deu para sincronizar', description: report.error?.message, variant: 'error' })
  }

  const onResend = async () => {
    const n = await queueEverything()
    toast({ title: 'Reenviando tudo', description: `${n} registros na fila.` })
    await onSyncNow()
  }

  const onDisconnect = () => {
    saveConfig(null)
    setSaved(null)
    setUrl('')
    setToken('')
    setTouched(false)
    setTest({ status: 'idle' })
    toast({ title: 'Planilha desconectada', description: 'Os dados continuam neste aparelho e na planilha.' })
  }

  return (
    <Card>
      <CardTitle
        action={
          <a href={SETUP_GUIDE_URL} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-small font-medium text-accent">
            <BookOpen className="size-4" /> Passo a passo
          </a>
        }
      >
        Google Sheets
      </CardTitle>

      <StatusBanner connected={!!saved} phase={sync.phase} lastSyncAt={sync.lastSyncAt} error={sync.error?.message ?? null} pending={pending} />

      <div className="mt-5 space-y-4">
        <Field label="URL do Web App" error={urlError} hint="Termina em /exec. Fica salva só neste aparelho.">
          {(id) => (
            <div className="relative">
              <Link2 className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-subtle" />
              <Input
                id={id}
                type="url"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value)
                  setTest({ status: 'idle' })
                }}
                onBlur={() => url && setTouched(true)}
                placeholder="https://script.google.com/macros/s/…/exec"
                className="pl-10"
              />
            </div>
          )}
        </Field>

        <Field label="Token secreto" error={tokenError}>
          {(id) => (
            <div className="space-y-2">
              <div className="relative">
                <KeyRound className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-subtle" />
                <Input
                  id={id}
                  type={reveal ? 'text' : 'password'}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={token}
                  onChange={(e) => {
                    setToken(e.target.value)
                    setTest({ status: 'idle' })
                  }}
                  placeholder="Cole ou gere um token"
                  className="pr-20 pl-10 font-mono text-small"
                />
                <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2">
                  {token && (
                    <Button variant="ghost" size="icon-sm" aria-label="Copiar token" onClick={onCopy}>
                      <Copy />
                    </Button>
                  )}
                  <Button variant="ghost" size="icon-sm" aria-label={reveal ? 'Esconder token' : 'Mostrar token'} onClick={() => setReveal((r) => !r)}>
                    {reveal ? <EyeOff /> : <Eye />}
                  </Button>
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={onGenerate}>
                <KeyRound /> Gerar token
              </Button>
            </div>
          )}
        </Field>

        <AnimatePresence initial={false}>
          {(test.status === 'ok' || test.status === 'error') && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
              role="status"
            >
              {test.status === 'ok' ? (
                <div className="flex gap-3 rounded-lg bg-income-soft p-3 text-small">
                  <CheckCircle2 className="size-5 shrink-0 text-income" />
                  <div>
                    <p className="font-medium text-fg">Conexão funcionando</p>
                    <p className="text-fg-muted">
                      Planilha "{test.result.spreadsheetName}" ·{' '}
                      {Object.entries(test.result.counts)
                        .filter(([k]) => TABLE_LABELS[k])
                        .map(([k, n]) => `${n} ${TABLE_LABELS[k]}`)
                        .join(', ')}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex gap-3 rounded-lg bg-danger-soft p-3 text-small">
                  <AlertCircle className="size-5 shrink-0 text-danger" />
                  <p className="text-fg">{test.message}</p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="secondary" onClick={onTest} disabled={test.status === 'testing' || busy}>
            {test.status === 'testing' ? <LoaderCircle className="animate-spin" /> : <CheckCircle2 />}
            Testar conexão
          </Button>
          <Button onClick={onSave} disabled={busy || (!dirty && !!saved)}>
            {busy && dirty ? <LoaderCircle className="animate-spin" /> : <UploadCloud />}
            {saved && !dirty ? 'Salvo' : 'Salvar e sincronizar'}
          </Button>
        </div>

        {saved && (
          <div className="space-y-1 border-t border-line pt-4">
            <SettingsRow icon={<RefreshCw className={cn(sync.phase === 'syncing' && 'animate-spin')} />} label="Sincronizar agora" hint="Envia o que falta e busca mudanças da planilha." onClick={onSyncNow} disabled={busy} />
            <SettingsRow icon={<UploadCloud />} label="Reenviar todos os dados" hint="Para repovoar uma planilha ou aba apagada." onClick={() => setConfirm('resend')} disabled={busy} />
            <SettingsRow icon={<Unplug />} label="Desconectar planilha" hint="Os dados ficam no aparelho; nada é apagado." onClick={() => setConfirm('disconnect')} tone="danger" />
          </div>
        )}
      </div>

      <ConfirmSheet
        open={confirm === 'resend'}
        onClose={() => setConfirm(null)}
        title="Reenviar todos os dados?"
        description={<p>Todos os registros deste aparelho vão para a fila e são enviados de novo. Nada é duplicado: cada linha tem um id único e a versão mais recente vence.</p>}
        confirmLabel="Reenviar"
        onConfirm={onResend}
      />
      <ConfirmSheet
        open={confirm === 'disconnect'}
        onClose={() => setConfirm(null)}
        title="Desconectar a planilha?"
        description={
          <>
            <p>O app para de sincronizar e esquece a URL e o token neste aparelho.</p>
            {pending > 0 && <p className="text-warning">Atenção: {pending} alterações ainda não foram enviadas.</p>}
          </>
        }
        confirmLabel="Desconectar"
        tone="danger"
        onConfirm={onDisconnect}
      />
    </Card>
  )
}

function StatusBanner({
  connected,
  phase,
  lastSyncAt,
  error,
  pending,
}: {
  connected: boolean
  phase: string
  lastSyncAt: string | null
  error: string | null
  pending: number
}) {
  let dot = 'bg-fg-subtle'
  let title = 'Não conectado'
  let text = 'Os dados ficam só neste aparelho. Conecte uma planilha para ter backup e usar em outros aparelhos.'
  if (connected) {
    if (phase === 'error') {
      dot = 'bg-danger'
      title = 'Erro na sincronização'
      text = error ?? ''
    } else if (phase === 'offline') {
      dot = 'bg-warning'
      title = 'Sem internet'
      text = pending ? `${pending} ${pending === 1 ? 'alteração espera' : 'alterações esperam'} a conexão voltar.` : 'Tudo salvo no aparelho.'
    } else if (phase === 'syncing') {
      dot = 'bg-accent animate-pulse'
      title = 'Sincronizando…'
      text = pending ? `${pending} na fila` : 'Buscando mudanças da planilha'
    } else {
      dot = pending ? 'bg-warning' : 'bg-income'
      title = pending ? `${pending} ${pending === 1 ? 'alteração pendente' : 'alterações pendentes'}` : 'Conectado'
      text = lastSyncAt ? `Última sincronização ${formatTimeAgo(lastSyncAt)}.` : 'Ainda não sincronizou.'
    }
  }
  return (
    <div className="flex gap-3 rounded-lg border border-line bg-surface/60 p-3">
      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', dot)} aria-hidden />
      <div className="min-w-0">
        <p className="text-small font-medium text-fg">{title}</p>
        <p className="text-small text-fg-subtle">{text}</p>
      </div>
    </div>
  )
}
