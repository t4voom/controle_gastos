import { KeyRound, LoaderCircle, LogOut, Pencil, RefreshCw, UploadCloud } from 'lucide-react'
import { useState } from 'react'
import { SettingsRow } from '@/components/app/settings-row'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { usePendingCount } from '@/db/hooks'
import { queueEverything } from '@/db/mutations'
import { cn } from '@/lib/cn'
import { formatTimeAgo } from '@/lib/dates'
import { setMyName, signOut } from '@/sync/auth'
import { syncNow, type SyncPhase } from '@/sync/engine'
import { isSignedIn, useSession } from '@/sync/session'
import { useSyncState } from '@/sync/useSync'
import { ChangePasswordSheet } from './ChangePasswordSheet'
import { Avatar, ErrorNote, NameField } from './fields'
import { errorMessage } from './helpers'

/** Conta: quem está logado, sincronização, nome, senha e sair. */
export function AccountSection() {
  const session = useSession()
  const sync = useSyncState()
  const pending = usePendingCount()
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<'resend' | 'signout' | null>(null)
  const [sheet, setSheet] = useState<'password' | 'name' | null>(null)

  if (!isSignedIn(session)) return null
  const { user } = session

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

  const onSignOut = async () => {
    if (pending > 0) {
      // Antes de apagar o aparelho, tenta mandar o que falta.
      const report = await syncNow({ pull: false })
      if (!report.ok) {
        toast({ title: 'Não saí da conta', description: 'Há alterações que ainda não foram enviadas. Tente de novo com internet.', variant: 'error' })
        return
      }
    }
    await signOut()
    toast({ title: 'Você saiu da conta', description: 'Os dados deste aparelho foram apagados. Na nuvem, nada mudou.' })
  }

  return (
    <Card>
      <CardTitle>Conta</CardTitle>

      <div className="mb-4 flex items-center gap-3">
        <Avatar name={user.name || user.email} className="size-12 text-body" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-medium text-fg">{user.name || 'Sem nome'}</p>
          <p className="truncate text-small text-fg-subtle">{user.email}</p>
        </div>
        {user.role === 'admin' && (
          <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-caption font-medium text-accent">Administrador</span>
        )}
      </div>

      <StatusBanner phase={sync.phase} lastSyncAt={sync.lastSyncAt} error={sync.error?.message ?? null} pending={pending} />

      <div className="-mx-2 mt-3 space-y-1">
        <SettingsRow
          icon={<RefreshCw className={cn(sync.phase === 'syncing' && 'animate-spin')} />}
          label="Sincronizar agora"
          hint="Envia o que falta e busca o que mudou nos outros aparelhos."
          onClick={onSyncNow}
          disabled={busy}
        />
        <SettingsRow icon={<Pencil />} label="Mudar meu nome" hint={user.name || 'Como você aparece no app.'} onClick={() => setSheet('name')} />
        <SettingsRow icon={<KeyRound />} label="Trocar senha" hint="Os outros aparelhos vão pedir para entrar de novo." onClick={() => setSheet('password')} />
        <SettingsRow icon={<UploadCloud />} label="Reenviar todos os dados" hint="Manda de novo tudo que está neste aparelho." onClick={() => setConfirm('resend')} disabled={busy} />
        <SettingsRow icon={<LogOut />} label="Sair da conta" hint="Apaga os dados deste aparelho; na nuvem continua tudo." onClick={() => setConfirm('signout')} tone="danger" />
      </div>

      <ChangePasswordSheet open={sheet === 'password'} onClose={() => setSheet(null)} />
      <Sheet open={sheet === 'name'} onClose={() => setSheet(null)} title="Mudar meu nome">
        {sheet === 'name' && <NameForm initial={user.name} onDone={() => setSheet(null)} />}
      </Sheet>
      <ConfirmSheet
        open={confirm === 'resend'}
        onClose={() => setConfirm(null)}
        title="Reenviar todos os dados?"
        description={<p>Todos os registros deste aparelho vão para a fila e são enviados de novo. Nada é duplicado: cada registro tem um id único e a versão mais recente vence.</p>}
        confirmLabel="Reenviar"
        onConfirm={onResend}
      />
      <ConfirmSheet
        open={confirm === 'signout'}
        onClose={() => setConfirm(null)}
        title="Sair da conta?"
        description={
          <>
            <p>Os lançamentos são apagados deste aparelho (continuam salvos na nuvem). Para voltar, é só entrar com seu e-mail e senha.</p>
            {pending > 0 && (
              <p className="text-warning">
                {pending} {pending === 1 ? 'alteração ainda não foi enviada' : 'alterações ainda não foram enviadas'}: o app tenta enviar antes de sair.
              </p>
            )}
          </>
        }
        confirmLabel="Sair"
        tone="danger"
        onConfirm={onSignOut}
      />
    </Card>
  )
}

function NameForm({ initial, onDone }: { initial: string; onDone: () => void }) {
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tried, setTried] = useState(false)

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await setMyName(name)
      toast({ title: 'Nome atualizado', variant: 'success' })
      onDone()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <NameField value={name} onChange={setName} error={tried && !name.trim() ? 'Informe seu nome.' : null} />
      <ErrorNote message={error} />
      <Button type="submit" size="lg" block disabled={busy}>
        {busy && <LoaderCircle className="animate-spin" />} Salvar
      </Button>
    </form>
  )
}

function StatusBanner({ phase, lastSyncAt, error, pending }: { phase: SyncPhase; lastSyncAt: string | null; error: string | null; pending: number }) {
  const waiting = pending ? `${pending} ${pending === 1 ? 'alteração espera' : 'alterações esperam'} para subir.` : ''
  let dot: string
  let title: string
  let text: string
  if (phase === 'error') {
    dot = 'bg-danger'
    title = 'Erro na sincronização'
    text = error ?? ''
  } else if (phase === 'offline') {
    dot = 'bg-warning'
    title = 'Sem internet'
    text = waiting || 'Tudo salvo no aparelho.'
  } else if (phase === 'syncing') {
    dot = 'bg-accent animate-pulse'
    title = 'Sincronizando…'
    text = pending ? `${pending} na fila` : 'Buscando mudanças'
  } else if (phase === 'unconfigured') {
    dot = 'bg-fg-subtle'
    title = 'Sem servidor'
    text = 'O app não está ligado ao Supabase neste build.'
  } else {
    dot = pending ? 'bg-warning' : 'bg-income'
    title = pending ? `${pending} ${pending === 1 ? 'alteração pendente' : 'alterações pendentes'}` : 'Tudo salvo na nuvem'
    text = lastSyncAt ? `Última sincronização ${formatTimeAgo(lastSyncAt)}.` : 'Ainda não sincronizou.'
  }
  return (
    <div className="flex gap-3 rounded-lg border border-line bg-surface/60 p-3" role="status">
      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', dot)} aria-hidden />
      <div className="min-w-0">
        <p className="text-small font-medium text-fg">{title}</p>
        <p className="text-small text-fg-subtle">{text}</p>
      </div>
    </div>
  )
}
