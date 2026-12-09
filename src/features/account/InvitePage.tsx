import { CheckCircle2, LoaderCircle, LogIn, Smartphone, UserPlus, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/app/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { acceptInvite, inviteInfo, type InviteStatus } from '@/sync/auth'
import { firstName, isSignedIn, loadSession, useSession, type SessionUser } from '@/sync/session'
import { supabaseConfigured } from '@/sync/supabase'
import { EmailField, ErrorNote, NameField, PasswordField } from './fields'
import { EMAIL_RE, errorMessage, MIN_PASSWORD } from './helpers'

type State = { status: 'loading' } | { status: 'problem'; message: string } | { status: 'ready' } | { status: 'done'; user: SessionUser }

const PROBLEMS: Record<Exclude<InviteStatus, 'ok'>, string> = {
  invalid: 'Este convite não existe. Confira se o link veio inteiro ou peça um novo.',
  used: 'Este convite já foi usado. Se a conta é sua, é só entrar com seu e-mail e senha.',
  expired: 'Este convite venceu (vale 7 dias). Peça um novo para quem administra o app.',
  full: 'O app já chegou ao limite de pessoas. Fale com quem administra.',
}

/** Abre o link de convite: confere o código e cria a conta com e-mail e senha. */
export default function InvitePage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const session = useSession()
  const code = (params.get('c') ?? '').trim()

  const [state, setState] = useState<State>(() =>
    !supabaseConfigured()
      ? { status: 'problem', message: 'O app ainda não foi ligado ao Supabase.' }
      : !code
        ? { status: 'problem', message: 'Link incompleto. Peça para a pessoa mandar o convite de novo.' }
        : { status: 'loading' },
  )
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!code || !supabaseConfigured() || isSignedIn(loadSession())) return
    let alive = true
    inviteInfo(code).then(
      (info) => alive && setState(info.status === 'ok' ? { status: 'ready' } : { status: 'problem', message: PROBLEMS[info.status] }),
      (err) => alive && setState({ status: 'problem', message: errorMessage(err) }),
    )
    return () => {
      alive = false
    }
  }, [code])

  if (state.status === 'done') {
    return (
      <>
        <PageHeader title={`Bem-vindo, ${firstName(state.user.name)}!`} />
        <div className="space-y-3">
          <Card className="flex gap-3">
            <CheckCircle2 className="size-6 shrink-0 text-income" />
            <p className="text-body text-fg-muted">Sua conta está pronta. O que você lançar fica salvo na nuvem e só você vê.</p>
          </Card>
          <Card>
            <p className="flex gap-3 text-small text-fg-muted">
              <Smartphone className="mt-0.5 size-4 shrink-0 text-accent" />
              <span>
                <strong className="text-fg">Em outro aparelho</strong> (ou no app instalado na tela de início), é só abrir o app e entrar com{' '}
                <strong className="text-fg">{state.user.email}</strong> e a sua senha.
              </span>
            </p>
          </Card>
          <Button size="lg" block onClick={() => navigate('/', { replace: true })}>
            Começar
          </Button>
        </div>
      </>
    )
  }

  if (isSignedIn(session)) {
    return (
      <>
        <PageHeader title="Convite" />
        <Card className="space-y-4">
          <p className="text-body text-fg-muted">
            Você já entrou como <strong className="text-fg">{session.user.name}</strong>. Para usar o convite e criar outra conta, saia primeiro em
            Configurações.
          </p>
          <Button block onClick={() => navigate('/config')}>
            Ir para Configurações
          </Button>
        </Card>
      </>
    )
  }

  const validEmail = EMAIL_RE.test(email.trim())

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!name.trim() || !validEmail || password.length < MIN_PASSWORD) return
    setBusy(true)
    setError(null)
    try {
      setState({ status: 'done', user: await acceptInvite(code, { name, email, password }) })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="Criar sua conta" eyebrow="Convite" />

      {state.status === 'loading' && (
        <Card className="flex items-center gap-3 text-body text-fg-muted">
          <LoaderCircle className="size-5 animate-spin text-accent" /> Conferindo o convite…
        </Card>
      )}

      {state.status === 'problem' && (
        <Card className="space-y-4">
          <div className="flex gap-3">
            <XCircle className="size-6 shrink-0 text-danger" />
            <p className="text-body text-fg-muted">{state.message}</p>
          </div>
          <Button variant="secondary" block onClick={() => navigate('/entrar')}>
            <LogIn /> Ir para entrar
          </Button>
        </Card>
      )}

      {state.status === 'ready' && (
        <form onSubmit={onSubmit}>
          <Card className="space-y-4">
            <p className="text-body text-fg-muted">Você foi convidado para o Controle de Gastos. Crie sua conta: os seus lançamentos são só seus.</p>
            <NameField value={name} onChange={setName} error={tried && !name.trim() ? 'Informe seu nome.' : null} />
            <EmailField value={email} onChange={setEmail} error={tried && !validEmail ? 'Informe um e-mail válido.' : null} />
            <PasswordField
              label="Crie uma senha"
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              hint={`Mínimo de ${MIN_PASSWORD} caracteres.`}
              error={tried && password.length < MIN_PASSWORD ? `Use pelo menos ${MIN_PASSWORD} caracteres.` : null}
            />
            <ErrorNote message={error} />
            <Button type="submit" size="lg" block disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <UserPlus />} Criar conta
            </Button>
          </Card>
          <p className="mt-4 px-1 text-center text-small text-fg-subtle">Esqueça este link depois de usar: ele só vale uma vez.</p>
        </form>
      )}
    </>
  )
}
