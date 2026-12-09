import { forwardRef, useId } from 'react'
import { cn } from '@/lib/cn'

export const inputClass =
  'h-12 w-full rounded-lg border border-line bg-surface px-4 text-body text-fg placeholder:text-fg-subtle outline-none transition-[border-color,box-shadow] focus:border-accent/60 focus:ring-4 focus:ring-accent/15 disabled:opacity-50'

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cn(inputClass, className)} {...props} />
})

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn(inputClass, 'h-auto min-h-20 resize-none py-3', className)} {...props} />
  },
)

interface FieldProps {
  label: string
  hint?: React.ReactNode
  error?: string | null
  className?: string
  children: (id: string) => React.ReactNode
}

/** Rótulo + campo + dica/erro, com acessibilidade ligada. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId()
  return (
    <div className={cn('space-y-2', className)}>
      <label htmlFor={id} className="block text-small font-medium text-fg-muted">
        {label}
      </label>
      {children(id)}
      {error ? (
        <p className="text-small text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-small text-fg-subtle">{hint}</p>
      ) : null}
    </div>
  )
}
