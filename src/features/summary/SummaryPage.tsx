import { Hammer } from 'lucide-react'
import { PageHeader } from '@/components/app/page-header'
import { EmptyState } from '@/components/ui/empty-state'

export default function SummaryPage() {
  return (
    <>
      <PageHeader title="Resumo do mês" />
      <EmptyState icon={<Hammer />} title="Em construção" description="Esta tela chega na próxima etapa." />
    </>
  )
}
