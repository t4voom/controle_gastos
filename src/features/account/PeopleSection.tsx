import { Copy, LoaderCircle, MessageCircle, RefreshCw, Share2, UserMinus, UserPlus, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { cn } from '@/lib/cn'
import { formatTimeAgo } from '@/lib/dates'
import { copyText, shareLink, whatsappLink } from '@/lib/share'
import { cancelInvite, createInvite, inviteLink, listPeople, removePerson, type PeopleList, type PendingInvite, type Person } from '@/sync/auth'
import { firstName, type SessionUser } from '@/sync/session'
import { Avatar } from './fields'
import { errorMessage } from './helpers'

interface ShareTarget {
  link: string
  expiresAt: string
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })

/** Só para quem administra: quem tem conta, convites e remover pessoas. */
export function PeopleSection({ me }: { me: SessionUser }) {
  const [list, setList] = useState<PeopleList | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [share, setShare] = useState<ShareTarget | null>(null)
  const [selected, setSelected] = useState<Person | null>(null)
  const [removing, setRemoving] = useState<Person | null>(null)

  const refresh = useCallback(async () => {
    try {
      setList(await listPeople())
      setLoadError(null)
    } catch (err) {
      setLoadError(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    let alive = true
    listPeople().then(
      (r) => alive && setList(r),
      (err) => alive && setLoadError(errorMessage(err)),
    )
    return () => {
      alive = false
    }
  }, [])

  const act = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
      await refresh()
    } catch (err) {
      toast({ title: 'Não deu certo', description: errorMessage(err), variant: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const onInvite = () =>
    act(async () => {
      const inv = await createInvite()
      setShare({ link: inviteLink(inv.code), expiresAt: inv.expiresAt })
    })

  const onRemove = (person: Person) =>
    act(async () => {
      await removePerson(person.id)
      toast({ title: `Conta de ${firstName(person.name) || person.email} removida`, description: 'A conta e todos os dados dela foram apagados.' })
    })

  const onCancelInvite = (invite: PendingInvite) => act(() => cancelInvite(invite.id))

  const used = list ? list.people.length + list.invites.length : 0
  const full = !!list && used >= list.maxUsers

  return (
    <Card>
      <CardTitle action={list && <span className="tabular text-small text-fg-subtle">{list.people.length} de {list.maxUsers}</span>}>Pessoas</CardTitle>

      {!list && !loadError && (
        <div className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {!list && loadError && (
        <div className="space-y-3">
          <p className="text-small text-fg-subtle">{loadError}</p>
          <Button variant="secondary" size="sm" onClick={() => void refresh()}>
            <RefreshCw /> Tentar de novo
          </Button>
        </div>
      )}

      {list && (
        <ul className="-mx-2 space-y-1">
          {list.people.map((p) => {
            const self = p.id === me.id
            const content = (
              <>
                <Avatar name={p.name || p.email} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body text-fg">
                    {p.name || p.email} {self && <span className="text-fg-subtle">(você)</span>}
                  </span>
                  <span className="block truncate text-small text-fg-subtle">
                    {p.role === 'admin' ? 'Administrador' : p.email}
                    {!self && p.lastSignInAt ? ` · entrou ${formatTimeAgo(p.lastSignInAt)}` : ''}
                  </span>
                </span>
              </>
            )
            return (
              <li key={p.id}>
                {self ? (
                  <div className="flex items-center gap-3 px-2 py-2">{content}</div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelected(p)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface"
                  >
                    {content}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {list && list.invites.length > 0 && (
        <div className="mt-3 space-y-1 border-t border-line pt-3">
          <p className="text-caption font-medium tracking-wide text-fg-subtle uppercase">Convites pendentes</p>
          {list.invites.map((inv) => (
            <div key={inv.id} className="flex items-center gap-3 py-1">
              <span className="min-w-0 flex-1 text-small">
                <span className="block truncate text-fg">Convite</span>
                <span className="block text-fg-subtle">Vale até {shortDate(inv.expiresAt)}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => void onCancelInvite(inv)} disabled={busy}>
                <X /> Cancelar
              </Button>
            </div>
          ))}
        </div>
      )}

      {list && (
        <div className="mt-4 space-y-2">
          <Button variant="accent-soft" block onClick={() => void onInvite()} disabled={busy || full}>
            {busy ? <LoaderCircle className="animate-spin" /> : <UserPlus />} Convidar pessoa
          </Button>
          <p className="text-center text-small text-fg-subtle">
            {full ? `Limite de ${list.maxUsers} pessoas (contando convites pendentes).` : 'Cada pessoa tem a própria conta e só vê os próprios dados.'}
          </p>
        </div>
      )}

      <Sheet open={!!selected} onClose={() => setSelected(null)} title={selected ? selected.name || selected.email : undefined} description={selected?.email}>
        {selected && (
          <div className="space-y-3">
            <p className="text-small text-fg-subtle">
              Esqueceu a senha? Peça para a pessoa tocar em <strong className="text-fg">Esqueci a senha</strong> na tela de entrar: chega um código no e-mail
              dela.
            </p>
            <Button
              variant="danger-soft"
              size="lg"
              block
              onClick={() => {
                setRemoving(selected)
                setSelected(null)
              }}
            >
              <UserMinus /> Remover conta
            </Button>
          </div>
        )}
      </Sheet>

      <ConfirmSheet
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Remover ${removing ? firstName(removing.name) || removing.email : ''}?`}
        description={
          <>
            <p>A conta é apagada junto com todos os lançamentos, categorias, orçamentos e fixos dela. A pessoa sai de todos os aparelhos.</p>
            <p className="font-medium text-danger">Isso não tem volta. Dá para convidar de novo, mas os dados não voltam.</p>
          </>
        }
        confirmLabel="Remover conta"
        tone="danger"
        onConfirm={() => removing && onRemove(removing)}
      />

      <ShareSheet target={share} onClose={() => setShare(null)} />
    </Card>
  )
}

function ShareSheet({ target, onClose }: { target: ShareTarget | null; onClose: () => void }) {
  const message = target ? `Oi! Te convidei para o Controle de Gastos. Abra o link e crie sua conta: ${target.link}` : ''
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
      title="Convite criado"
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
          <p className="text-small text-fg-subtle">A pessoa abre o link, cria a conta com e-mail e senha e começa a usar o app com os dados dela.</p>
          <p className="text-small text-fg-subtle">Guarde o link agora: por segurança, ele não aparece de novo.</p>
        </div>
      )}
    </Sheet>
  )
}
