import { KeyRound, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { changePassword } from '@/sync/api'
import { loadConfig } from '@/sync/config'
import { ErrorNote, PasswordField } from './fields'
import { errorMessage, MIN_PASSWORD } from './helpers'

export function ChangePasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Trocar senha" description="Os outros aparelhos com esta conta vão pedir para entrar de novo.">
      {/* Remonta a cada abertura: campos sempre limpos. */}
      {open && <ChangePasswordForm onDone={onClose} />}
    </Sheet>
  )
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    const config = loadConfig()
    if (!current || next.length < MIN_PASSWORD || !config) return
    setBusy(true)
    setError(null)
    try {
      await changePassword(config, current, next)
      toast({ title: 'Senha trocada', description: 'Use a nova senha para entrar nos outros aparelhos.', variant: 'success' })
      onDone()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <PasswordField label="Senha atual" value={current} onChange={setCurrent} autoComplete="current-password" error={tried && !current ? 'Informe a senha atual.' : null} />
      <PasswordField
        label="Nova senha"
        value={next}
        onChange={setNext}
        autoComplete="new-password"
        hint={`Mínimo de ${MIN_PASSWORD} caracteres.`}
        error={tried && next.length < MIN_PASSWORD ? `Use pelo menos ${MIN_PASSWORD} caracteres.` : null}
      />
      <ErrorNote message={error} />
      <Button type="submit" size="lg" block disabled={busy}>
        {busy ? <LoaderCircle className="animate-spin" /> : <KeyRound />} Salvar nova senha
      </Button>
    </form>
  )
}
