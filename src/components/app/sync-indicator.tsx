import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, Check, CloudOff, HardDrive, LogIn, RefreshCw, Settings } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { syncNow } from '@/sync/engine'
import { useSyncIndicator, type SyncIndicator as Indicator } from '@/sync/useSync'
import { cn } from '@/lib/cn'
import { spring } from '@/styles/motion'
import { Button } from '../ui/button'
import { Sheet } from '../ui/sheet'

function describe(ind: Indicator): { icon: React.ReactNode; label: string; tone: string } {
  switch (ind.kind) {
    case 'local':
      return { icon: <HardDrive />, label: 'Só no aparelho', tone: 'text-fg-muted' }
    case 'signedOut':
      return { icon: <LogIn />, label: ind.expired ? 'Entrar de novo' : 'Entrar', tone: 'text-warning' }
    case 'synced':
      return { icon: <Check />, label: 'Sincronizado', tone: 'text-income' }
    case 'pending':
      return { icon: <RefreshCw />, label: `${ind.pending} ${ind.pending === 1 ? 'pendente' : 'pendentes'}`, tone: 'text-warning' }
    case 'syncing':
      return { icon: <RefreshCw className="animate-spin" />, label: 'Sincronizando', tone: 'text-accent' }
    case 'offline':
      return {
        icon: <CloudOff />,
        label: ind.pending ? `Offline · ${ind.pending} ${ind.pending === 1 ? 'pendente' : 'pendentes'}` : 'Offline',
        tone: 'text-fg-muted',
      }
    case 'error':
      return { icon: <AlertCircle />, label: 'Erro · tentar de novo', tone: 'text-danger' }
  }
}

/** Pílula discreta com o status da sincronização. */
export function SyncIndicator({ className }: { className?: string }) {
  const ind = useSyncIndicator()
  const navigate = useNavigate()
  const [details, setDetails] = useState(false)
  const { icon, label, tone } = describe(ind)

  const onClick = () => {
    if (ind.kind === 'local') navigate('/config')
    else if (ind.kind === 'signedOut') navigate('/entrar')
    else if (ind.kind === 'error') setDetails(true)
    else void syncNow()
  }

  return (
    <>
      <motion.button
        type="button"
        layout
        onClick={onClick}
        whileTap={{ scale: 0.95 }}
        transition={spring.snappy}
        aria-live="polite"
        className={cn(
          'flex h-8 items-center gap-1.5 rounded-full border border-line bg-elevated/70 px-3 text-caption font-medium backdrop-blur [&_svg]:size-3.5',
          tone,
          className,
        )}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={ind.kind}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            className="flex items-center"
          >
            {icon}
          </motion.span>
        </AnimatePresence>
        <motion.span layout="position" className="whitespace-nowrap">
          {label}
        </motion.span>
      </motion.button>

      <Sheet open={details} onClose={() => setDetails(false)} title="Não foi possível sincronizar">
        {ind.kind === 'error' && (
          <div className="space-y-5">
            <p className="text-body text-fg-muted">{ind.message}</p>
            {ind.pending > 0 && (
              <p className="rounded-lg border border-line bg-surface p-3 text-small text-fg-muted">
                {ind.pending} {ind.pending === 1 ? 'alteração está guardada' : 'alterações estão guardadas'} no aparelho e{' '}
                {ind.pending === 1 ? 'será enviada' : 'serão enviadas'} assim que a conexão funcionar.
              </p>
            )}
            <div className="grid gap-2">
              <Button
                size="lg"
                block
                onClick={() => {
                  setDetails(false)
                  void syncNow()
                }}
              >
                <RefreshCw /> Tentar de novo
              </Button>
              <Button
                variant="secondary"
                size="lg"
                block
                onClick={() => {
                  setDetails(false)
                  navigate('/config')
                }}
              >
                <Settings /> Abrir configurações
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  )
}
