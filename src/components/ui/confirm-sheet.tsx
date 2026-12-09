import { useState } from 'react'
import { Button } from './button'
import { Sheet } from './sheet'

interface ConfirmSheetProps {
  open: boolean
  onClose: () => void
  title: string
  description?: React.ReactNode
  confirmLabel: string
  tone?: 'danger' | 'primary'
  onConfirm: () => Promise<unknown> | unknown
}

/** Confirmação em bottom sheet (no lugar do confirm() do navegador). */
export function ConfirmSheet({ open, onClose, title, description, confirmLabel, tone = 'primary', onConfirm }: ConfirmSheetProps) {
  const [busy, setBusy] = useState(false)
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm()
                onClose()
              } finally {
                setBusy(false)
              }
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      {description && <div className="space-y-2 pb-2 text-body text-fg-muted">{description}</div>}
    </Sheet>
  )
}
