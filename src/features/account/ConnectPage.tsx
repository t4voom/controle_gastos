import { ArrowLeft, BookOpen, CheckCircle2, KeyRound, Link2, LoaderCircle, LogIn, RefreshCw, Sparkles, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/app/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { SETUP_GUIDE_URL } from '@/lib/links'
import { login, recoverAccount, setupOwner, status, type AuthResult, type StatusResult } from '@/sync/api'
import { startSession } from '@/sync/account'
import { checkWebAppUrl, extractWebAppUrl, fixedSheetsUrl, isSignedIn, URL_PROBLEM_MESSAGES } from '@/sync/config'
import { firstName } from '@/sync/people'
import { useSheetsConfig } from '@/sync/useConfig'
import { EmailField, ErrorNote, LocalDataChoice, NameField, PasswordField } from './fields'
import { EMAIL_RE, errorMessage, MIN_PASSWORD, useLocalTransactionCount } from './helpers'

type Step = 'url' | 'checking' | 'setup' | 'login' | 'recover'

const TITLES: Record<Step, string> = {
  url: 'Conectar planilha',
  checking: 'Conectar planilha',
  setup: 'Criar sua conta',
  login: 'Entrar',
  recover: 'Esqueci a senha',
}

/**
 * Entrar: o script diz se a planilha já tem dono → cria a conta do dono (com
 * a chave de configuração) ou entra com e-mail e senha. Com a planilha fixa
 * no deploy, não há passo de URL; sem ela, a pessoa cola a URL antes.
 */
export default function ConnectPage() {
  const [params] = useSearchParams()
  const config = useSheetsConfig()
  const navigate = useNavigate()
  const localCount = useLocalTransactionCount()

  const fixed = fixedSheetsUrl()
  const initialUrl = fixed || extractWebAppUrl(params.get('u') ?? config?.url ?? '')
  const autoCheck = !!initialUrl && !checkWebAppUrl(initialUrl) && !isSignedIn(config)

  const [url, setUrl] = useState(initialUrl)
  const [step, setStep] = useState<Step>(autoCheck ? 'checking' : 'url')
  const [info, setInfo] = useState<StatusResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)

  const [name, setName] = useState('')
  const [email, setEmail] = useState(params.get('e') ?? config?.user?.email ?? '')
  const [password, setPassword] = useState('')
  const [setupKey, setSetupKey] = useState('')
  const [keepLocal, setKeepLocal] = useState(true)

  const applyStatus = (s: StatusResult) => {
    setInfo(s)
    setError(null)
    setTried(false)
    setStep(s.needsSetup ? 'setup' : 'login')
  }

  useEffect(() => {
    if (!autoCheck) return
    let alive = true
    status(initialUrl).then(
      (s) => alive && applyStatus(s),
      (e) => {
        if (!alive) return
        setError(errorMessage(e))
        setStep('url')
      },
    )
    return () => {
      alive = false
    }
  }, [autoCheck, initialUrl])

  if (isSignedIn(config)) {
    return (
      <>
        <PageHeader title="Conta" />
        <Card className="space-y-4">
          <div className="flex gap-3">
            <CheckCircle2 className="size-6 shrink-0 text-income" />
            <p className="text-body text-fg-muted">
              Você já está conectado como <strong className="text-fg">{config.user.name}</strong> ({config.user.email}).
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

  const cleanUrl = extractWebAppUrl(url)
  const urlProblem = checkWebAppUrl(cleanUrl)

  const onCheck = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setTried(true)
    if (urlProblem) return
    setUrl(cleanUrl)
    setBusy(true)
    setError(null)
    try {
      applyStatus(await status(cleanUrl))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const finish = async (auth: AuthResult) => {
    await startSession(cleanUrl, auth, { discardLocal: localCount > 0 && !keepLocal })
    toast({ title: `Olá, ${firstName(auth.user.name)}!`, description: 'Conectado à planilha. Sincronizando…', variant: 'success' })
    navigate('/', { replace: true })
  }

  const run = async (action: () => Promise<AuthResult>) => {
    setBusy(true)
    setError(null)
    try {
      await finish(await action())
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const emailError = tried && !EMAIL_RE.test(email.trim()) ? 'Informe um e-mail válido.' : null
  const newPasswordError = tried && password.length < MIN_PASSWORD ? `Use pelo menos ${MIN_PASSWORD} caracteres.` : null
  const keyError = tried && !setupKey.trim() ? 'Cole a chave que aparece no registro da função setup.' : null

  const onSetup = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!name.trim() || emailError || !EMAIL_RE.test(email.trim()) || password.length < MIN_PASSWORD || !setupKey.trim()) return
    void run(() => setupOwner(cleanUrl, { setupKey: setupKey.trim(), name: name.trim(), email: email.trim(), password }))
  }

  const onLogin = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!EMAIL_RE.test(email.trim()) || !password) return
    void run(() => login(cleanUrl, { email: email.trim(), password }))
  }

  const onRecover = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!EMAIL_RE.test(email.trim()) || password.length < MIN_PASSWORD || !setupKey.trim()) return
    void run(() => recoverAccount(cleanUrl, { setupKey: setupKey.trim(), email: email.trim(), password }))
  }

  const goTo = (next: Step) => {
    setStep(next)
    setError(null)
    setTried(false)
    setPassword('')
  }

  const changeSheet = () => {
    setInfo(null)
    goTo('url')
  }

  const eyebrow = info && step !== 'url' ? `Planilha "${info.spreadsheetName}"` : undefined

  return (
    <>
      <PageHeader title={fixed && (step === 'url' || step === 'checking') ? 'Entrar' : TITLES[step]} eyebrow={eyebrow} />

      {step === 'checking' && (
        <Card className="flex items-center gap-3 text-body text-fg-muted">
          <LoaderCircle className="size-5 animate-spin text-accent" /> Falando com a planilha…
        </Card>
      )}

      {step === 'url' && fixed && (
        <Card className="space-y-4">
          <p className="text-body text-fg-muted">Não deu para falar com a planilha agora.</p>
          <ErrorNote message={error} />
          <Button size="lg" block disabled={busy} onClick={() => void onCheck()}>
            {busy ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Tentar de novo
          </Button>
        </Card>
      )}

      {step === 'url' && !fixed && (
        <form onSubmit={onCheck} className="space-y-3">
          <Card className="space-y-4">
            <p className="text-body text-fg-muted">
              Cole a URL do Web App da sua planilha — ou o link de convite/acesso que alguém te mandou.
            </p>
            <Field
              label="URL do Web App ou link"
              error={tried && urlProblem ? URL_PROBLEM_MESSAGES[urlProblem] : null}
              hint="Fica salva só neste aparelho."
            >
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
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/…/exec"
                    className="pl-10"
                  />
                </div>
              )}
            </Field>
            <ErrorNote message={error} />
            <Button type="submit" size="lg" block disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <LogIn />} Continuar
            </Button>
          </Card>
          <Card className="space-y-3 text-small text-fg-muted">
            <p className="flex gap-3">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-accent" />
              <span>
                Ainda não tem planilha?{' '}
                <a href={SETUP_GUIDE_URL} target="_blank" rel="noreferrer" className="font-medium text-accent">
                  Siga o passo a passo
                </a>{' '}
                (uns 10 minutos, sem programar).
              </span>
            </p>
            <p className="flex gap-3">
              <UserPlus className="mt-0.5 size-4 shrink-0 text-fg-subtle" />
              <span>Recebeu um convite? Abra o link do convite neste aparelho — ou cole ele aqui em cima para entrar.</span>
            </p>
          </Card>
        </form>
      )}

      {step === 'setup' && info && (
        <form onSubmit={onSetup}>
          <Card className="space-y-4">
            <p className="text-body text-fg-muted">
              Esta planilha ainda não tem contas. Crie a sua — você será o dono e depois pode convidar outras pessoas.
            </p>
            {!info.setupKeyReady && (
              <p className="rounded-lg bg-warning/10 p-3 text-small text-fg">
                O script ainda não gerou a chave. No Apps Script, escolha a função <strong>setup</strong> e clique em ▶ Executar.
              </p>
            )}
            <Field label="Chave de configuração" error={keyError} hint="Aparece no registro de execução da função setup, no Apps Script.">
              {(id) => (
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-subtle" />
                  <Input
                    id={id}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    value={setupKey}
                    onChange={(e) => setSetupKey(e.target.value.toUpperCase())}
                    placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
                    className="pl-10 font-mono tracking-wide"
                  />
                </div>
              )}
            </Field>
            <NameField value={name} onChange={setName} error={tried && !name.trim() ? 'Informe seu nome.' : null} />
            <EmailField value={email} onChange={setEmail} error={emailError} />
            <PasswordField value={password} onChange={setPassword} autoComplete="new-password" hint={`Mínimo de ${MIN_PASSWORD} caracteres.`} error={newPasswordError} />
            <LocalDataChoice count={localCount} keep={keepLocal} onChange={setKeepLocal} />
            <ErrorNote message={error} />
            <Button type="submit" size="lg" block disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <UserPlus />} Criar conta e conectar
            </Button>
            {!fixed && <BackLink onClick={changeSheet}>Usar outra planilha</BackLink>}
          </Card>
        </form>
      )}

      {step === 'login' && (
        <form onSubmit={onLogin}>
          <Card className="space-y-4">
            <EmailField value={email} onChange={setEmail} error={emailError} />
            <PasswordField value={password} onChange={setPassword} autoComplete="current-password" error={tried && !password ? 'Informe sua senha.' : null} />
            <LocalDataChoice count={localCount} keep={keepLocal} onChange={setKeepLocal} />
            <ErrorNote message={error} />
            <Button type="submit" size="lg" block disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <LogIn />} Entrar
            </Button>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" size="sm" onClick={() => goTo('recover')}>
                Esqueci a senha
              </Button>
              {!fixed && <BackLink onClick={changeSheet}>Usar outra planilha</BackLink>}
            </div>
          </Card>
          {fixed && (
            <p className="mt-4 flex gap-3 px-1 text-small text-fg-subtle">
              <UserPlus className="mt-0.5 size-4 shrink-0" />
              <span>Ainda não tem conta? Peça um convite para quem cuida da planilha (em Configurações › Pessoas) e abra o link neste aparelho.</span>
            </p>
          )}
        </form>
      )}

      {step === 'recover' && (
        <form onSubmit={onRecover} className="space-y-3">
          <Card className="space-y-2 text-small text-fg-muted">
            <p>
              <strong className="text-fg">Não é o dono da planilha?</strong> Peça ao dono um link para redefinir a senha (em Configurações › Pessoas).
            </p>
            <p>
              <strong className="text-fg">É o dono?</strong> Use a chave de configuração, que aparece ao rodar a função setup no Apps Script.
            </p>
          </Card>
          <Card className="space-y-4">
            <Field label="Chave de configuração" error={keyError}>
              {(id) => (
                <Input
                  id={id}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={setupKey}
                  onChange={(e) => setSetupKey(e.target.value.toUpperCase())}
                  placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
                  className="font-mono tracking-wide"
                />
              )}
            </Field>
            <EmailField value={email} onChange={setEmail} error={emailError} />
            <PasswordField label="Nova senha" value={password} onChange={setPassword} autoComplete="new-password" hint={`Mínimo de ${MIN_PASSWORD} caracteres.`} error={newPasswordError} />
            <LocalDataChoice count={localCount} keep={keepLocal} onChange={setKeepLocal} />
            <ErrorNote message={error} />
            <Button type="submit" size="lg" block disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <KeyRound />} Redefinir e entrar
            </Button>
            <BackLink onClick={() => goTo('login')}>Voltar para entrar</BackLink>
          </Card>
        </form>
      )}

      {step !== 'url' && step !== 'checking' && (!fixed || step === 'setup') && (
        <a href={SETUP_GUIDE_URL} target="_blank" rel="noreferrer" className="mt-4 flex items-center justify-center gap-1.5 text-small text-fg-subtle">
          <BookOpen className="size-4" /> Guia da planilha
        </a>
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
