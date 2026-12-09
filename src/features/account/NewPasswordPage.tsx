import { KeyRound, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { PageHeader } from '@/components/app/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { toast } from '@/components/ui/toast'
import { setNewPassword } from '@/sync/auth'
import { ErrorNote, PasswordField } from './fields'
import { errorMessage, MIN_PASSWORD } from './helpers'

/** Aberta pelo link do e-mail de "esqueci a senha" (o Supabase já validou o link). */
export default function NewPasswordPage() {
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (password.length < MIN_PASSWORD) return
    setBusy(true)
    setError(null)
    try {
      await setNewPassword(password)
      toast({ title: 'Senha nova salva', description: 'Use ela para entrar nos outros aparelhos.', variant: 'success' })
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="Nova senha" />
      <form onSubmit={onSubmit}>
        <Card className="space-y-4">
          <p className="text-body text-fg-muted">Escolha a senha nova da sua conta.</p>
          <PasswordField
            label="Nova senha"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            hint={`Mínimo de ${MIN_PASSWORD} caracteres.`}
            error={tried && password.length < MIN_PASSWORD ? `Use pelo menos ${MIN_PASSWORD} caracteres.` : null}
          />
          <ErrorNote message={error} />
          <Button type="submit" size="lg" block disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : <KeyRound />} Salvar e entrar
          </Button>
          <Button variant="ghost" size="sm" onClick={() => navigate('/entrar', { replace: true })}>
            Cancelar
          </Button>
        </Card>
      </form>
    </>
  )
}
