import { BookOpen, KeyRound, Link2, LogIn, LogOut, RefreshCw, Unplug, UploadCloud } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { SettingsRow } from '@/components/app/settings-row'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { toast } from '@/components/ui/toast'
import { usePendingCount } from '@/db/hooks'
import { queueEverything } from '@/db/mutations'
import { cn } from '@/lib/cn'
import { formatTimeAgo } from '@/lib/dates'
import { SETUP_GUIDE_URL } from '@/lib/links'
import { copyText } from '@/lib/share'
import { forgetSpreadsheet, signOut } from '@/sync/account'
import { appLink, fixedSheetsUrl, isSignedIn, loadConfig } from '@/sync/config'
import { syncNow, type SyncPhase } from '@/sync/engine'
import { useSheetsConfig } from '@/sync/useConfig'
import { useSyncState } from '@/sync/useSync'
import { ChangePasswordSheet } from './ChangePasswordSheet'
import { Avatar } from './fields'

/** Planilha + conta: conectar, entrar, sair, trocar senha, sincronizar. */
export function AccountSection() {
  const config = useSheetsConfig()
  const sync = useSyncState()
  const pending = usePendingCount()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<'resend' | 'signout' | 'forget' | null>(null)
  const [passwordOpen, setPasswordOpen] = useState(false)

  const signedIn = isSignedIn(config)
  /** Planilha fixa no app: nada de trocar de planilha nem mandar link com a URL. */
  const fixed = !!fixedSheetsUrl()
  const expired = sync.error?.code === 'UNAUTHORIZED'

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
        toast({ title: 'Não saí da conta', description: 'Há alterações que ainda não foram para a planilha. Tente de novo com internet.', variant: 'error' })
        return
      }
    }
    await signOut()
    toast({ title: 'Você saiu da conta', description: 'Os dados deste aparelho foram apagados. Na planilha, nada mudou.' })
  }

  const onCopyAccessLink = async () => {
    const current = loadConfig()
    if (!current) return
    const ok = await copyText(appLink('entrar', { u: current.url }))
    toast(
      ok
        ? { title: 'Link copiado', description: 'Abra no outro aparelho e entre com seu e-mail e senha.' }
        : { title: 'Não deu para copiar', variant: 'error' },
    )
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
        Planilha e conta
      </CardTitle>

      {signedIn && (
        <div className="mb-4 flex items-center gap-3">
          <Avatar name={config.user.name} className="size-12 text-body" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body font-medium text-fg">{config.user.name}</p>
            <p className="truncate text-small text-fg-subtle">{config.user.email}</p>
          </div>
          <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-caption font-medium text-fg-muted">
            {config.user.role === 'owner' ? 'Dono' : 'Membro'}
          </span>
        </div>
      )}

      <StatusBanner
        state={!config ? 'none' : signedIn ? 'in' : expired ? 'expired' : 'out'}
        phase={sync.phase}
        lastSyncAt={sync.lastSyncAt}
        error={sync.error?.message ?? null}
        pending={pending}
      />

      {!config && (
        <div className="mt-4 space-y-3">
          <Button size="lg" block onClick={() => navigate(fixed ? '/entrar' : '/conectar')}>
            <LogIn /> {fixed ? 'Entrar' : 'Conectar planilha ou entrar'}
          </Button>
          <p className="text-center text-small text-fg-subtle">Recebeu um convite? Abra o link dele neste aparelho.</p>
        </div>
      )}

      {config && !signedIn && (
        <div className="mt-4 space-y-3">
          <Button size="lg" block onClick={() => navigate('/entrar')}>
            <LogIn /> Entrar
          </Button>
          {!fixed && (
            <div className="-mx-2">
              <SettingsRow icon={<Unplug />} label="Usar outra planilha" hint="Esquece a URL desta planilha neste aparelho." onClick={() => setConfirm('forget')} />
            </div>
          )}
        </div>
      )}

      {signedIn && (
        <div className="-mx-2 mt-3 space-y-1">
          <SettingsRow
            icon={<RefreshCw className={cn(sync.phase === 'syncing' && 'animate-spin')} />}
            label="Sincronizar agora"
            hint="Envia o que falta e busca as mudanças da planilha."
            onClick={onSyncNow}
            disabled={busy}
          />
          <SettingsRow icon={<KeyRound />} label="Trocar senha" hint="Os outros aparelhos vão pedir para entrar de novo." onClick={() => setPasswordOpen(true)} />
          {!fixed && <SettingsRow icon={<Link2 />} label="Entrar em outro aparelho" hint="Copia um link que já abre a tela de entrar." onClick={onCopyAccessLink} />}
          <SettingsRow icon={<UploadCloud />} label="Reenviar todos os dados" hint="Para repovoar uma planilha ou aba apagada." onClick={() => setConfirm('resend')} disabled={busy} />
          {!fixed && <SettingsRow icon={<Unplug />} label="Usar outra planilha" hint="Os lançamentos deste aparelho vão junto para a nova." onClick={() => setConfirm('forget')} />}
          <SettingsRow icon={<LogOut />} label="Sair da conta" hint="Apaga os dados deste aparelho; a planilha continua igual." onClick={() => setConfirm('signout')} tone="danger" />
        </div>
      )}

      <ChangePasswordSheet open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      <ConfirmSheet
        open={confirm === 'resend'}
        onClose={() => setConfirm(null)}
        title="Reenviar todos os dados?"
        description={<p>Todos os registros deste aparelho vão para a fila e são enviados de novo. Nada é duplicado: cada linha tem um id único e a versão mais recente vence.</p>}
        confirmLabel="Reenviar"
        onConfirm={onResend}
      />
      <ConfirmSheet
        open={confirm === 'signout'}
        onClose={() => setConfirm(null)}
        title="Sair da conta?"
        description={
          <>
            <p>Os lançamentos são apagados deste aparelho (continuam na planilha). Para voltar, é só entrar com seu e-mail e senha.</p>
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
      <ConfirmSheet
        open={confirm === 'forget'}
        onClose={() => setConfirm(null)}
        title="Usar outra planilha?"
        description={<p>O app esquece esta planilha neste aparelho e abre a tela para conectar outra. Os lançamentos que estão aqui continuam e são enviados para a nova planilha.</p>}
        confirmLabel="Esquecer planilha"
        onConfirm={() => {
          forgetSpreadsheet()
          navigate('/conectar')
        }}
      />
    </Card>
  )
}

function StatusBanner({
  state,
  phase,
  lastSyncAt,
  error,
  pending,
}: {
  state: 'none' | 'out' | 'expired' | 'in'
  phase: SyncPhase
  lastSyncAt: string | null
  error: string | null
  pending: number
}) {
  const waiting = pending ? ` ${pending} ${pending === 1 ? 'alteração espera' : 'alterações esperam'} para subir.` : ''
  let dot = 'bg-fg-subtle'
  let title = 'Não conectado'
  let text = 'Os dados ficam só neste aparelho. Conecte uma planilha para ter backup, usar em outros aparelhos e dividir com outra pessoa.'
  if (state === 'expired') {
    dot = 'bg-warning'
    title = 'Sessão expirada'
    text = `Entre de novo para voltar a sincronizar. Seus dados continuam no aparelho.${waiting}`
  } else if (state === 'out') {
    dot = 'bg-warning'
    title = 'Você saiu da conta'
    text = 'Entre para ver e sincronizar os lançamentos da planilha.'
  } else if (state === 'in') {
    if (phase === 'error') {
      dot = 'bg-danger'
      title = 'Erro na sincronização'
      text = error ?? ''
    } else if (phase === 'offline') {
      dot = 'bg-warning'
      title = 'Sem internet'
      text = pending ? waiting.trim() : 'Tudo salvo no aparelho.'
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
    <div className="flex gap-3 rounded-lg border border-line bg-surface/60 p-3" role="status">
      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', dot)} aria-hidden />
      <div className="min-w-0">
        <p className="text-small font-medium text-fg">{title}</p>
        <p className="text-small text-fg-subtle">{text}</p>
      </div>
    </div>
  )
}
