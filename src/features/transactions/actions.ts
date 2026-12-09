import { toast } from '@/components/ui/toast'
import { deleteTransactions, restoreTransactions } from '@/db/mutations'

/** Exclui (soft delete) e oferece "Desfazer" num toast. */
export async function deleteWithUndo(ids: string[], label?: string) {
  if (!ids.length) return
  await deleteTransactions(ids)
  toast({
    title: label ?? (ids.length > 1 ? `${ids.length} lançamentos excluídos` : 'Lançamento excluído'),
    variant: 'info',
    action: { label: 'Desfazer', onClick: () => void restoreTransactions(ids) },
  })
}

/** Desfaz uma criação recente (com opção de refazer). */
export async function undoCreate(ids: string[]) {
  await deleteTransactions(ids)
  toast({ title: 'Desfeito', variant: 'info', action: { label: 'Refazer', onClick: () => void restoreTransactions(ids) } })
}
