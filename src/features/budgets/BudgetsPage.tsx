import { Hammer } from 'lucide-react'
import { PageHeader } from '@/components/app/page-header'
import { EmptyState } from '@/components/ui/empty-state'

export default function BudgetsPage() {
  return (
    <>
      <PageHeader title="Orçamentos" />
      <EmptyState icon={<Hammer />} title="Em construção" description="Esta tela chega na próxima etapa." />
    </>
  )
}
