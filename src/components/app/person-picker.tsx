import { Segmented } from '@/components/ui/segmented'
import type { Person } from '@/sync/api'
import { firstName } from '@/sync/people'

interface PersonPickerProps {
  people: Person[]
  meId: string
  value: string | null
  onChange: (personId: string | null) => void
  size?: 'sm' | 'md'
  className?: string
}

const ALL = '__todos__'

/** "Todos · Eu · Ana": quem lançou. Só faz sentido com mais de uma pessoa. */
export function PersonPicker({ people, meId, value, onChange, size = 'sm', className }: PersonPickerProps) {
  const others = people.filter((p) => !p.removed && p.id !== meId)
  const options = [
    { value: ALL, label: 'Todos' },
    { value: meId, label: 'Eu' },
    ...others.map((p) => ({ value: p.id, label: firstName(p.name) })),
  ]
  // Pessoa removida escolhida pela URL: mostra também, para não sumir o filtro.
  const removed = value && !options.some((o) => o.value === value) ? people.find((p) => p.id === value) : undefined
  if (removed) options.push({ value: removed.id, label: firstName(removed.name) })
  return (
    <Segmented
      aria-label="Quem lançou"
      size={size}
      value={value ?? ALL}
      onChange={(v) => onChange(v === ALL ? null : v)}
      options={options}
      className={className}
    />
  )
}
