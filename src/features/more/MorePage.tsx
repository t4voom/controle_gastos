import { motion } from 'framer-motion'
import { Repeat, Settings, Tags } from 'lucide-react'
import { PageHeader } from '@/components/app/page-header'
import { SettingsRow } from '@/components/app/settings-row'
import { SyncIndicator } from '@/components/app/sync-indicator'
import { Card } from '@/components/ui/card'
import { useCategories, useRecurringList } from '@/db/hooks'
import { recurringMonthlyTotals } from '@/domain/recurring'
import { formatBRL } from '@/lib/format'
import { fadeUp } from '@/styles/motion'

export default function MorePage() {
  const recurring = useRecurringList()
  const categories = useCategories()
  const active = recurring?.filter((r) => r.active).length ?? 0
  const sums = recurring ? recurringMonthlyTotals(recurring) : null

  return (
    <>
      <PageHeader title="Mais" actions={<SyncIndicator />} />
      <motion.div {...fadeUp}>
        <Card className="px-3 py-2">
          <SettingsRow
            to="/fixos"
            icon={<Repeat />}
            label="Fixos"
            hint={recurring ? (active ? `${active} ativos · ${formatBRL(sums?.expense ?? 0, { hideZeroCents: true })}/mês em gastos` : 'Aluguel, assinaturas, salário…') : ' '}
          />
          <SettingsRow to="/categorias" icon={<Tags />} label="Categorias" hint={categories ? `${categories.length} categorias e palavras-chave` : ' '} />
          <SettingsRow to="/config" icon={<Settings />} label="Configurações" hint="Planilha, conta, pessoas, tema e CSV" />
        </Card>
      </motion.div>
    </>
  )
}
