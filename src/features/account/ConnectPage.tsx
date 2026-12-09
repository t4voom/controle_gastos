import { ArrowLeft, BookOpen, CheckCircle2, KeyRound, LoaderCircle, LogIn, MailCheck, ShieldCheck, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/app/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { SETUP_GUIDE_URL } from '@/lib/links'
import { appStatus, createAdmin, sendPasswordReset, setNewPassword, signIn, takeStaleResetLink, verifyResetCode } from '@/sync/auth'
import { firstName, isSignedIn, loadSession, useSession, type SessionUser } from '@/sync/session'
import { supabaseConfigured } from '@/sync/supabase'
import { EmailField, ErrorNote, NameField, PasswordField } from './fields'
import { EMAIL_RE, errorMessage, MIN_PASSWORD } from './helpers'

type Step = 'login' | 'setup' | 'forgot' | 'code'

const TITLES: Record<Step, string> = {
  login: 'Entrar',
  setup: 'Primeiro acesso',
  forgot: 'Esqueci a senha',
  code: 'Nova senha',
}

/**
 * Entrar com e-mail e senha. Na primeira vez (banco sem ninguém) cria a
 * conta de administrador; "Esqueci a senha" manda um código por e-mail.
 */
export default function ConnectPage() {
  const [params] = useSearchParams()
  const session = useSession()
  const navigate = useNavigate()

  const [step, setStep] = useState<Step>('login')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)

  const [name, setName] = useState('')
  const [email, setEmail] = useState(params.get('e') ?? session.user?.email ?? '')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')

  useEffect(() => {
    let alive = true
    void takeStaleResetLink().then((stale) => {
      if (alive && stale) setError('Esse link não vale neste navegador (ou já foi usado). Peça um novo e abra o link no mesmo aparelho e navegador em que pediu.')
    })
    // Banco ainda sem administrador? A tela já abre no "Primeiro acesso".
    if (supabaseConfigured() && !isSignedIn(loadSession())) {
      appStatus().then(
        (s) => alive && s.needsSetup && setStep((cur) => (cur === 'login' ? 'setup' : cur)),
        () => {},
      )
    }
    return () => {
      alive = false
    }
  }, [])

  if (!supabaseConfigured()) {
    return (
      <>
        <PageHeader title="Entrar" />
        <Card className="space-y-3">
          <p className="text-body text-fg-muted">O app ainda não foi ligado ao Supabase: faltam as chaves no deploy.</p>
          <a href={SETUP_GUIDE_URL} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-small font-medium text-accent">
            <BookOpen className="size-4" /> Ver o passo a passo
          </a>
        </Card>
      </>
    )
  }

  if (isSignedIn(session)) {
    return (
      <>
        <PageHeader title="Conta" />
        <Card className="space-y-4">
          <div className="flex gap-3">
            <CheckCircle2 className="size-6 shrink-0 text-income" />
            <p className="text-body text-fg-muted">
              Você já entrou como <strong className="text-fg">{session.user.name}</strong> ({session.user.email}).
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button onClick={() => navigate('/')}>Ir para o início</Button>
            <Button variant="secondary" onClick={() => navigate('/config')}>
              Configurações
            </Button>
          </div>
        </Card>
      </>
    )
  }

  const finish = (user: SessionUser) => {
    const first = firstName(user.name)
    toast({ title: first ? `Olá, ${first}!` : 'Olá!', description: 'Sincronizando seus dados…', variant: 'success' })
    navigate('/', { replace: true })
  }

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const goTo = (next: Step) => {
    setStep(next)
    setError(null)
    setTried(false)
    setPassword('')
    setCode('')
  }

  const validEmail = EMAIL_RE.test(email.trim())
  const emailError = tried && !validEmail ? 'Informe um e-mail válido.' : null
  const newPasswordError = tried && password.length < MIN_PASSWORD ? `Use pelo menos ${MIN_PASSWORD} caracteres.` : null
  const cleanCode = code.replace(/\D/g, '')

  const onLogin = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!validEmail || !password) return
    void run(async () => finish(await signIn(email, password)))
  }

  const onSetup = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!name.trim() || !validEmail || password.length < MIN_PASSWORD) return
    void run(async () => finish(await createAdmin({ name, email, password })))
  }

  const onForgot = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!validEmail) return
    void run(async () => {
      await sendPasswordReset(email)
      goTo('code')
    })
  }

  const onCode = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (cleanCode.length < 6 || password.length < MIN_PASSWORD) return
    void run(async () => {
      await verifyResetCode(email, cleanCode)
      finish(await setNewPassword(password))
    })
  }

  return (
    <>
      <PageHeader title={TITLES[step]} />

      {step === 'login' && (
        <form onSubmit={onLogin}>
          <Card className="space-y-4">
            <EmailField value={email} onChange={setEmail} error={emailError} />
            <PasswordField value={password} onChange={setPassword} autoComplete="current-password" error={tried && !password ? 'Informe sua senha.' : null} />
            <ErrorNote message={error} />
            <Button type="submit" size="lg" block disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <LogIn />} Entrar
            </Button>
            <Button variant="ghost" size="sm" onClick={() => goTo('forgot')}>
              Esqueci a senha
            </Button>
          </Card>
          <p className="mt-4 flex gap-3 px-1 text-small text-fg-subtle">
            <UserPlus className="mt-0.5 size-4 shrink-0" />
            <span>Ainda não tem conta? Peça um convite para quem administra o app e abra o link neste aparelho.</span>
          </p>
        </form>
      )}

      {step === 'setup' && (
        <form onSubmit={onSetup}>
          <Card className="space-y-4">
            <div className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-accent" />
              <p className="text-body text-fg-muted">
                O app ainda não tem ninguém. Crie a conta de <strong className="text-fg">administrador</strong> com o mesmo e-mail que você colocou no
                SQL do Supabase. Depois é só convidar as outras pessoas.
              </p>
            </div>
            <NameField value={name} onChange={setName} error={tried && !name.trim() ? 'Informe seu nome.' : null} />
            <EmailField value={email} onChange={setEmail} error={emailError} />
            <PasswordField label="Crie uma senha" value={password} onChange={setPassword} autoComplete="new-password" hint={`Mínimo de ${MIN_PASSWORD} caracteres.`} error={newPasswordError} />
            <ErrorNote message={error} />
            <Button type="submit" size="lg" block disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <UserPlus />} Criar conta de administrador
            </Button>
            <Button variant="ghost" size="sm" onClick={() => goTo('login')}>
              Já tenho conta
            </Button>
          </Card>
        </form>
      )}

      {step === 'forgot' && (
        <form onSubmit={onForgot}>
          <Card className="space-y-4">
            <p className="text-body text-fg-muted">Digite o e-mail da sua conta. Vamos mandar um link para você criar uma senha nova.</p>
            <EmailField value={email} onChange={setEmail} error={emailError} />
            <ErrorNote message={error} />
            <Button type="submit" size="lg" block disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <MailCheck />} Enviar e-mail
            </Button>
            <BackLink onClick={() => goTo('login')}>Voltar para entrar</BackLink>
          </Card>
        </form>
      )}

      {step === 'code' && (
        <form onSubmit={onCode}>
          <Card className="space-y-4">
            <div className="flex gap-3">
              <MailCheck className="mt-0.5 size-5 shrink-0 text-accent" />
              <div className="space-y-2 text-body text-fg-muted">
                <p>
                  Se existe uma conta com <strong className="text-fg">{email.trim()}</strong>, chegou um e-mail (olhe também o spam).
                </p>
                <p>
                  Toque no link <strong className="text-fg">Reset password</strong> <strong className="text-fg">neste mesmo aparelho e navegador</strong>: o
                  app abre direto na tela de nova senha.
                </p>
              </div>
            </div>
            <p className="border-t border-line pt-4 text-small text-fg-subtle">O e-mail trouxe um código? Digite aqui:</p>
            <Field label="Código do e-mail" error={tried && cleanCode.length < 6 ? 'Digite o código que chegou no e-mail (ou use o link).' : null}>
              {(id) => (
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-subtle" />
                  <Input
                    id={id}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={12}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="123456"
                    className="pl-10 font-mono tracking-[0.3em]"
                  />
                </div>
              )}
            </Field>
            <PasswordField label="Nova senha" value={password} onChange={setPassword} autoComplete="new-password" hint={`Mínimo de ${MIN_PASSWORD} caracteres.`} error={newPasswordError} />
            <ErrorNote message={error} />
            <Button type="submit" size="lg" block disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <KeyRound />} Salvar e entrar
            </Button>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <BackLink onClick={() => goTo('forgot')}>Mandar de novo</BackLink>
              <Button variant="ghost" size="sm" onClick={() => goTo('login')}>
                Lembrei a senha
              </Button>
            </div>
          </Card>
        </form>
      )}
    </>
  )
}

function BackLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button variant="ghost" size="sm" onClick={onClick}>
      <ArrowLeft /> {children}
    </Button>
  )
}
