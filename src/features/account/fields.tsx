import { AlertCircle, Eye, EyeOff, LockKeyhole, Mail, User } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/cn'
import { initials } from '@/sync/people'

export function PasswordField({
  label = 'Senha',
  value,
  onChange,
  autoComplete,
  hint,
  error,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  autoComplete: 'current-password' | 'new-password'
  hint?: string
  error?: string | null
}) {
  const [reveal, setReveal] = useState(false)
  return (
    <Field label={label} hint={hint} error={error}>
      {(id) => (
        <div className="relative">
          <LockKeyhole className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input
            id={id}
            type={reveal ? 'text' : 'password'}
            autoComplete={autoComplete}
            autoCapitalize="off"
            spellCheck={false}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="pr-12 pl-10"
          />
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute top-1/2 right-1.5 -translate-y-1/2"
            aria-label={reveal ? 'Esconder senha' : 'Mostrar senha'}
            onClick={() => setReveal((r) => !r)}
          >
            {reveal ? <EyeOff /> : <Eye />}
          </Button>
        </div>
      )}
    </Field>
  )
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div className="flex gap-3 rounded-lg bg-danger-soft p-3 text-small" role="alert">
      <AlertCircle className="size-5 shrink-0 text-danger" />
      <p className="text-fg">{message}</p>
    </div>
  )
}

/** "Enviar os lançamentos deste aparelho para a planilha?" (só aparece se houver algum). */
export function LocalDataChoice({ count, keep, onChange }: { count: number; keep: boolean; onChange: (keep: boolean) => void }) {
  if (count === 0) return null
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-line bg-surface/60 p-3">
      <div className="min-w-0 text-small">
        <p className="font-medium text-fg">
          Enviar {count === 1 ? 'o lançamento' : `os ${count} lançamentos`} deste aparelho
        </p>
        <p className="text-fg-subtle">
          {keep ? 'Eles vão para a planilha junto com os outros.' : 'Eles serão apagados deste aparelho antes de conectar.'}
        </p>
      </div>
      <Switch checked={keep} onChange={onChange} label="Enviar lançamentos deste aparelho" />
    </div>
  )
}

export function Avatar({ name, className, muted }: { name: string; className?: string; muted?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-full text-small font-semibold',
        muted ? 'bg-surface-2 text-fg-subtle' : 'bg-accent-soft text-accent',
        className,
      )}
    >
      {initials(name)}
    </span>
  )
}

export function NameField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error: string | null }) {
  return (
    <Field label="Seu nome" error={error} hint="Aparece na coluna “Quem” da planilha.">
      {(id) => (
        <div className="relative">
          <User className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input id={id} autoComplete="name" maxLength={40} value={value} onChange={(e) => onChange(e.target.value)} className="pl-10" />
        </div>
      )}
    </Field>
  )
}

export function EmailField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error: string | null }) {
  return (
    <Field label="E-mail" error={error}>
      {(id) => (
        <div className="relative">
          <Mail className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input
            id={id}
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="off"
            spellCheck={false}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="pl-10"
          />
        </div>
      )}
    </Field>
  )
}
