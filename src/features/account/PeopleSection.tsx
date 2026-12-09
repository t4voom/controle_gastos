import { Copy, KeyRound, LoaderCircle, MessageCircle, Share2, UserMinus, UserPlus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { cn } from '@/lib/cn'
import { copyText, shareLink, whatsappLink } from '@/lib/share'
import { cancelInvite, createInvite, createResetLink, listPeople, removePerson, type PendingInvite, type Person } from '@/sync/api'
import { appLink, fixedSheetsUrl, loadConfig, type SessionUser } from '@/sync/config'
import { firstName, savePeople, usePeople } from '@/sync/people'
import { Avatar } from './fields'
import { errorMessage } from './helpers'

interface ShareTarget {
  kind: 'invite' | 'reset'
  link: string
  expiresAt: string
  name?: string
}

/** Com a planilha fixa no app, o link só precisa do código. */
const inviteLink = (url: string, code: string) => appLink('convite', fixedSheetsUrl() ? { c: code } : { u: url, c: code })

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })

/** Quem usa a planilha. O dono convida, remove e gera links de nova senha. */
export function PeopleSection({ me }: { me: SessionUser }) {
  const people = usePeople().filter((p) => !p.removed)
  const isOwner = me.role === 'owner'
  const [invites, setInvites] = useState<PendingInvite[]>([])
  const [busy, setBusy] = useState(false)
  const [share, setShare] = useState<ShareTarget | null>(null)
  const [selected, setSelected] = useState<Person | null>(null)
  const [removing, setRemoving] = useState<Person | null>(null)

  useEffect(() => {
    const config = loadConfig()
    if (!config) return
    let alive = true
    listPeople(config).then(
      (r) => {
        if (!alive) return
        savePeople(r.people)
        setInvites(r.invites ?? [])
      },
      () => {
        /* offline: fica com a lista guardada */
      },
    )
    return () => {
      alive = false
    }
  }, [])

  const withConfig = async <T,>(fn: (config: NonNullable<ReturnType<typeof loadConfig>>) => Promise<T>): Promise<T | null> => {
    const config = loadConfig()
    if (!config) return null
    setBusy(true)
    try {
      return await fn(config)
    } catch (err) {
      toast({ title: 'Não deu certo', description: errorMessage(err), variant: 'error' })
      return null
    } finally {
      setBusy(false)
    }
  }

  const onInvite = async () => {
    const r = await withConfig((config) => createInvite(config).then((res) => ({ res, url: config.url })))
    if (!r) return
    setInvites(r.res.invites)
    setShare({ kind: 'invite', link: inviteLink(r.url, r.res.code), expiresAt: r.res.expiresAt })
  }

  const onResetLink = async (person: Person) => {
    setSelected(null)
    const r = await withConfig((config) => createResetLink(config, person.id).then((res) => ({ res, url: config.url })))
    if (!r) return
    setInvites(r.res.invites)
    setShare({ kind: 'reset', link: inviteLink(r.url, r.res.code), expiresAt: r.res.expiresAt, name: person.name })
  }

  const onRemove = async (person: Person) => {
    const r = await withConfig((config) => removePerson(config, person.id))
    if (!r) return
    savePeople(r.people)
    setInvites(r.invites ?? [])
    toast({ title: `${firstName(person.name)} não tem mais acesso`, description: 'Os lançamentos que a pessoa fez continuam na planilha.' })
  }

  const onCancelInvite = async (invite: PendingInvite) => {
    const r = await withConfig((config) => cancelInvite(config, invite.id))
    if (r) setInvites(r.invites ?? [])
  }

  return (
    <Card>
      <CardTitle>Pessoas</CardTitle>
      <ul className="-mx-2 space-y-1">
        {people.map((p) => {
          const self = p.id === me.id
          const canManage = isOwner && !self && p.role !== 'owner'
          const content = (
            <>
              <Avatar name={p.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body text-fg">
                  {p.name} {self && <span className="text-fg-subtle">(você)</span>}
                </span>
                <span className="block truncate text-small text-fg-subtle">
                  {p.role === 'owner' ? 'Dono' : 'Membro'}
                  {p.email ? ` · ${p.email}` : ''}
                </span>
              </span>
            </>
          )
          return (
            <li key={p.id}>
              {canManage ? (
                <button
                  type="button"
                  onClick={() => setSelected(p)}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface"
                >
                  {content}
                </button>
              ) : (
                <div className="flex items-center gap-3 px-2 py-2">{content}</div>
              )}
            </li>
          )
        })}
      </ul>

      {isOwner && invites.length > 0 && (
        <div className="mt-3 space-y-1 border-t border-line pt-3">
          <p className="text-caption font-medium tracking-wide text-fg-subtle uppercase">Links pendentes</p>
          {invites.map((inv) => (
            <div key={inv.id} className="flex items-center gap-3 py-1">
              <span className="min-w-0 flex-1 text-small">
                <span className="block truncate text-fg">{inv.kind === 'reset' ? `Nova senha · ${inv.name}` : 'Convite'}</span>
                <span className="block text-fg-subtle">Vale até {shortDate(inv.expiresAt)}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => onCancelInvite(inv)} disabled={busy}>
                <X /> Cancelar
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4">
        {isOwner ? (
          <Button variant="accent-soft" block onClick={onInvite} disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : <UserPlus />} Convidar pessoa
          </Button>
        ) : (
          <p className="text-small text-fg-subtle">Só o dono da planilha convida ou remove pessoas.</p>
        )}
      </div>

      <Sheet open={!!selected} onClose={() => setSelected(null)} title={selected?.name}>
        {selected && (
          <div className="space-y-2">
            <Button variant="secondary" size="lg" block onClick={() => onResetLink(selected)}>
              <KeyRound /> Link para criar nova senha
            </Button>
            <Button
              variant="danger-soft"
              size="lg"
              block
              onClick={() => {
                setRemoving(selected)
                setSelected(null)
              }}
            >
              <UserMinus /> Remover acesso
            </Button>
          </div>
        )}
      </Sheet>

      <ConfirmSheet
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Remover ${removing ? firstName(removing.name) : ''}?`}
        description={
          <p>
            A pessoa sai da conta em todos os aparelhos e não consegue mais entrar. Os lançamentos que ela fez continuam na planilha. Dá para convidar de
            novo depois.
          </p>
        }
        confirmLabel="Remover acesso"
        tone="danger"
        onConfirm={() => removing && onRemove(removing)}
      />

      <ShareSheet target={share} onClose={() => setShare(null)} />
    </Card>
  )
}

function ShareSheet({ target, onClose }: { target: ShareTarget | null; onClose: () => void }) {
  const message = target
    ? target.kind === 'invite'
      ? `Oi! Te convidei para controlar os gastos comigo no app Controle de Gastos. Abra o link e crie sua conta: ${target.link}`
      : `Use este link para criar uma nova senha no Controle de Gastos: ${target.link}`
    : ''
  const canShare = typeof navigator !== 'undefined' && !!navigator.share

  const onShare = async () => {
    if (!target) return
    const r = await shareLink({ title: 'Controle de Gastos', text: message.replace(target.link, '').trim(), url: target.link })
    if (r === 'copied') toast({ title: 'Link copiado' })
  }

  const onCopy = async () => {
    if (!target) return
    toast((await copyText(target.link)) ? { title: 'Link copiado' } : { title: 'Não deu para copiar', variant: 'error' })
  }

  return (
    <Sheet
      open={!!target}
      onClose={onClose}
      title={target?.kind === 'reset' ? `Link de nova senha · ${target.name ?? ''}` : 'Convite criado'}
      description={target ? `Vale por 7 dias (até ${shortDate(target.expiresAt)}) e só pode ser usado uma vez.` : undefined}
    >
      {target && (
        <div className="space-y-4">
          <p className="rounded-lg border border-line bg-surface p-3 font-mono text-caption break-all text-fg-muted select-all">{target.link}</p>
          <div className="grid gap-2">
            {canShare && (
              <Button size="lg" block onClick={onShare}>
                <Share2 /> Compartilhar
              </Button>
            )}
            <a
              href={whatsappLink(message)}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: canShare ? 'secondary' : 'primary', size: 'lg', block: true }))}
            >
              <MessageCircle /> Mandar pelo WhatsApp
            </a>
            <Button variant="secondary" size="lg" block onClick={onCopy}>
              <Copy /> Copiar link
            </Button>
          </div>
          <p className="text-small text-fg-subtle">
            {target.kind === 'invite'
              ? 'A pessoa abre o link, cria a conta com e-mail e senha e passa a ver e lançar na mesma planilha.'
              : 'A pessoa abre o link e escolhe uma senha nova. Os aparelhos dela vão pedir para entrar de novo.'}
          </p>
        </div>
      )}
    </Sheet>
  )
}
