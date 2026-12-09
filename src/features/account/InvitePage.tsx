import { CheckCircle2, Copy, KeyRound, LoaderCircle, Smartphone, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/app/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { toast } from '@/components/ui/toast'
import { copyText } from '@/lib/share'
import { acceptInvite, inviteInfo, type AuthResult, type InviteInfo } from '@/sync/api'
import { startSession } from '@/sync/account'
import { appLink, checkWebAppUrl, extractWebAppUrl, fixedSheetsUrl, isSignedIn } from '@/sync/config'
import { firstName } from '@/sync/people'
import { useSheetsConfig } from '@/sync/useConfig'
import { EMAIL_RE, errorMessage, MIN_PASSWORD, useLocalTransactionCount } from './helpers'
import { EmailField, ErrorNote, LocalDataChoice, NameField, PasswordField } from './fields'

type State =
  | { status: 'loading' }
  | { status: 'invalid'; message: string }
  | { status: 'ready'; info: InviteInfo }
  | { status: 'done'; user: AuthResult['user'] }

/** Abre o link de convite (ou de redefinir senha) que o dono mandou. */
export default function InvitePage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const config = useSheetsConfig()
  const localCount = useLocalTransactionCount()
  const fixed = fixedSheetsUrl()
  const url = fixed || extractWebAppUrl(params.get('u') ?? '')
  const code = (params.get('c') ?? '').trim()
  const badLink = !code || !!checkWebAppUrl(url)
  const blocked = isSignedIn(config) && !badLink

  const [state, setState] = useState<State>(
    badLink ? { status: 'invalid', message: 'Link incompleto. Peça para a pessoa mandar o convite de novo.' } : { status: 'loading' },
  )
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [keepLocal, setKeepLocal] = useState(true)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (badLink || blocked) return
    let alive = true
    inviteInfo(url, code).then(
      (info) => alive && setState({ status: 'ready', info }),
      (err) => alive && setState({ status: 'invalid', message: errorMessage(err) }),
    )
    return () => {
      alive = false
    }
  }, [badLink, blocked, url, code])

  const accessLink = appLink('entrar', { u: url })

  if (state.status === 'done') {
    return (
      <>
        <PageHeader title={`Bem-vindo, ${firstName(state.user.name)}!`} />
        <div className="space-y-3">
          <Card className="flex gap-3">
            <CheckCircle2 className="size-6 shrink-0 text-income" />
            <p className="text-body text-fg-muted">Tudo pronto. Os lançamentos da planilha já estão chegando neste aparelho.</p>
          </Card>
          {fixed ? (
            <Card>
              <p className="flex gap-3 text-small text-fg-muted">
                <Smartphone className="mt-0.5 size-4 shrink-0 text-accent" />
                <span>
                  <strong className="text-fg">Em outro aparelho</strong> (ou no app instalado na tela de início), é só abrir o app e entrar com{' '}
                  <strong className="text-fg">{state.user.email}</strong> e a sua senha.
                </span>
              </p>
            </Card>
          ) : (
            <Card className="space-y-3">
              <p className="flex gap-3 text-small text-fg-muted">
                <Smartphone className="mt-0.5 size-4 shrink-0 text-accent" />
                <span>
                  <strong className="text-fg">Vai instalar o app na tela de início?</strong> No iPhone, o app instalado começa sem conta: abra ele,
                  toque em <strong className="text-fg">Entrar</strong> e cole este link de acesso.
                </span>
              </p>
              <Button
                variant="secondary"
                block
                onClick={async () => toast((await copyText(accessLink)) ? { title: 'Link de acesso copiado' } : { title: 'Não deu para copiar', variant: 'error' })}
              >
                <Copy /> Copiar link de acesso
              </Button>
            </Card>
          )}
          <Button size="lg" block onClick={() => navigate('/', { replace: true })}>
            Começar
          </Button>
        </div>
      </>
    )
  }

  if (blocked) {
    return (
      <>
        <PageHeader title="Convite" />
        <Card className="space-y-4">
          <p className="text-body text-fg-muted">
            Este aparelho já está conectado como <strong className="text-fg">{config?.user?.name}</strong>. Para usar o convite com outra conta, saia
            primeiro em Configurações › Conta.
          </p>
          <Button variant="secondary" block onClick={() => navigate('/config')}>
            Abrir configurações
          </Button>
        </Card>
      </>
    )
  }

  if (state.status === 'loading') {
    return (
      <>
        <PageHeader title="Convite" />
        <Card className="flex items-center gap-3 text-body text-fg-muted">
          <LoaderCircle className="size-5 animate-spin text-accent" /> Abrindo o convite…
        </Card>
      </>
    )
  }

  if (state.status === 'invalid') {
    return (
      <>
        <PageHeader title="Convite" />
        <Card className="space-y-4">
          <ErrorNote message={state.message} />
          <Button variant="secondary" block onClick={() => navigate('/')}>
            Ir para o início
          </Button>
        </Card>
      </>
    )
  }

  const { info } = state
  const isReset = info.kind === 'reset'
  const emailOk = EMAIL_RE.test(email.trim())
  const passwordOk = password.length >= MIN_PASSWORD

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!passwordOk || (!isReset && (!name.trim() || !emailOk))) return
    setBusy(true)
    setError(null)
    try {
      const auth = await acceptInvite(url, isReset ? { code, password } : { code, name: name.trim(), email: email.trim(), password })
      await startSession(url, auth, { discardLocal: localCount > 0 && !keepLocal })
      setState({ status: 'done', user: auth.user })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={isReset ? 'Nova senha' : 'Você foi convidado'} eyebrow={`Planilha "${info.spreadsheetName}"`} />
      <form onSubmit={onSubmit}>
        <Card className="space-y-4">
          <p className="text-body text-fg-muted">
            {isReset ? (
              <>
                Crie uma nova senha para <strong className="text-fg">{info.name}</strong> ({info.email}). Os outros aparelhos vão pedir para entrar de
                novo.
              </>
            ) : (
              <>
                <strong className="text-fg">{info.invitedBy || 'Alguém'}</strong> convidou você para controlar os gastos juntos. Crie sua conta: cada
                lançamento mostra quem fez.
              </>
            )}
          </p>
          {!isReset && (
            <>
              <NameField value={name} onChange={setName} error={tried && !name.trim() ? 'Informe seu nome.' : null} />
              <EmailField value={email} onChange={setEmail} error={tried && !emailOk ? 'Informe um e-mail válido.' : null} />
            </>
          )}
          <PasswordField
            label={isReset ? 'Nova senha' : 'Crie uma senha'}
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            hint={`Mínimo de ${MIN_PASSWORD} caracteres.`}
            error={tried && !passwordOk ? `Use pelo menos ${MIN_PASSWORD} caracteres.` : null}
          />
          <LocalDataChoice count={localCount} keep={keepLocal} onChange={setKeepLocal} />
          <ErrorNote message={error} />
          <Button type="submit" size="lg" block disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : isReset ? <KeyRound /> : <UserPlus />}
            {isReset ? 'Salvar senha e entrar' : 'Criar conta e entrar'}
          </Button>
        </Card>
      </form>
    </>
  )
}
