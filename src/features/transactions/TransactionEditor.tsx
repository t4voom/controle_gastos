/**
 * Editor global de lançamentos: qualquer tela pode abrir o bottom sheet de
 * criação/edição e excluir com "desfazer".
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { Transaction } from '@/domain/types'
import { deleteWithUndo } from './actions'
import { TransactionSheet, type TransactionPrefill } from './TransactionSheet'

interface EditorApi {
  openNew: (prefill?: TransactionPrefill) => void
  openEdit: (tx: Transaction) => void
  deleteWithUndo: (ids: string[], label?: string) => Promise<void>
}

const EditorContext = createContext<EditorApi | null>(null)

export function useTransactionEditor(): EditorApi {
  const ctx = useContext(EditorContext)
  if (!ctx) throw new Error('useTransactionEditor precisa do TransactionEditorProvider')
  return ctx
}

// Mantém o conteúdo durante a animação de fechar (só `open` muda).
interface EditorState {
  open: boolean
  /** Muda a cada abertura: recria o formulário com os dados certos. */
  session: number
  tx: Transaction | null
  prefill?: TransactionPrefill
}

export function TransactionEditorProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<EditorState>({ open: false, session: 0, tx: null })
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), [])

  const api = useMemo<EditorApi>(
    () => ({
      openNew: (prefill) => setState((s) => ({ open: true, session: s.session + 1, tx: null, prefill })),
      openEdit: (tx) => setState((s) => ({ open: true, session: s.session + 1, tx })),
      deleteWithUndo,
    }),
    [],
  )

  return (
    <EditorContext.Provider value={api}>
      {children}
      <TransactionSheet key={state.session} open={state.open} onClose={close} tx={state.tx} prefill={state.prefill} />
    </EditorContext.Provider>
  )
}
