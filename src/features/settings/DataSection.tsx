import { useLiveQuery } from 'dexie-react-hooks'
import { Download, FlaskConical, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { SettingsRow } from '@/components/app/settings-row'
import { Card, CardTitle } from '@/components/ui/card'
import { ConfirmSheet } from '@/components/ui/confirm-sheet'
import { toast } from '@/components/ui/toast'
import { useCategoryMap, usePendingCount, useTransactions } from '@/db/hooks'
import { wipeLocalData } from '@/db/mutations'
import { hasSampleData, loadSampleData, removeSampleData } from '@/db/sample'
import { shareOrDownload, transactionsToCSV } from '@/lib/csv'
import { todayISO } from '@/lib/dates'
import { isSignedIn, loadConfig } from '@/sync/config'
import { syncNow } from '@/sync/engine'

/** Exportar CSV, dados de exemplo e limpar o aparelho. */
export function DataSection() {
  const txs = useTransactions()
  const categories = useCategoryMap()
  const pending = usePendingCount()
  const sample = useLiveQuery(() => hasSampleData(), [])
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<'wipe' | 'sample' | null>(null)
  const connected = isSignedIn(loadConfig())

  const exportCSV = async () => {
    if (!txs || !categories) return
    if (txs.length === 0) {
      toast({ title: 'Nada para exportar', description: 'Ainda não há lançamentos.', variant: 'info' })
      return
    }
    const result = await shareOrDownload(`controle-gastos-${todayISO()}.csv`, transactionsToCSV(txs, categories))
    if (result !== 'cancelled') toast({ title: 'CSV exportado', description: `${txs.length} lançamentos · abre no Excel e no Google Planilhas.` })
  }

  const toggleSample = async () => {
    setBusy(true)
    try {
      if (sample) {
        const n = await removeSampleData()
        toast({ title: 'Dados de exemplo removidos', description: `${n} registros apagados.` })
      } else {
        const n = await loadSampleData()
        toast({ title: 'Dados de exemplo carregados', description: `${n} lançamentos criados.` })
      }
    } finally {
      setBusy(false)
    }
  }

  const wipe = async () => {
    await wipeLocalData()
    toast({ title: 'Dados do aparelho apagados', description: connected ? 'Buscando de novo o que está na planilha…' : undefined })
    if (connected) void syncNow()
  }

  return (
    <Card>
      <CardTitle>Dados</CardTitle>
      <div className="-mx-2 space-y-1">
        <SettingsRow icon={<Download />} label="Exportar CSV" hint="Todos os lançamentos, pronto para Excel ou Planilhas." onClick={exportCSV} disabled={!txs} />
        <SettingsRow
          icon={<FlaskConical />}
          label={sample ? 'Remover dados de exemplo' : 'Carregar dados de exemplo'}
          hint={sample ? 'Apaga só o que foi criado como exemplo.' : 'Dois meses de lançamentos fictícios para explorar o app.'}
          onClick={() => (sample ? void toggleSample() : setConfirm('sample'))}
          disabled={busy || sample === undefined}
        />
        <SettingsRow icon={<Trash2 />} label="Apagar dados deste aparelho" hint="Limpa lançamentos, categorias e a fila de envio." onClick={() => setConfirm('wipe')} tone="danger" />
      </div>

      <ConfirmSheet
        open={confirm === 'sample'}
        onClose={() => setConfirm(null)}
        title="Carregar dados de exemplo?"
        description={
          <>
            <p>Cria lançamentos, fixos e orçamentos fictícios para você ver o app funcionando. Dá para remover depois com um toque.</p>
            {connected && <p className="text-warning">Com a planilha conectada, eles também serão enviados para ela (e apagados de lá ao remover).</p>}
          </>
        }
        confirmLabel="Carregar"
        onConfirm={toggleSample}
      />
      <ConfirmSheet
        open={confirm === 'wipe'}
        onClose={() => setConfirm(null)}
        title="Apagar dados deste aparelho?"
        tone="danger"
        confirmLabel="Apagar tudo"
        description={
          <>
            <p>Todos os lançamentos, categorias, orçamentos e fixos guardados neste aparelho serão apagados.</p>
            {pending > 0 && (
              <p className="font-medium text-danger">
                {pending} {pending === 1 ? 'alteração ainda não foi enviada' : 'alterações ainda não foram enviadas'} para a planilha e {pending === 1 ? 'será perdida' : 'serão perdidas'}.
              </p>
            )}
            {connected ? (
              <p>A planilha não é alterada: o que está nela volta na próxima sincronização.</p>
            ) : (
              <p className="font-medium text-danger">Sem planilha conectada, isso não tem volta.</p>
            )}
          </>
        }
        onConfirm={wipe}
      />
    </Card>
  )
}
