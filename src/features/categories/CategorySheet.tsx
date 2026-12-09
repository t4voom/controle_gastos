import { Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { CategoryAvatar } from '@/components/app/category-avatar'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { deleteCategory, saveCategory } from '@/db/mutations'
import { CATEGORY_COLORS, EMOJI_SUGGESTIONS, OUTROS_ID } from '@/domain/categories'
import type { Category, CategoryKind } from '@/domain/types'
import { cn } from '@/lib/cn'
import { normalize } from '@/lib/text'

/** Último "caractere visível" (um emoji pode ter vários code points). */
function lastGrapheme(text: string): string {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const parts = [...new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }).segment(text)]
    return parts.at(-1)?.segment ?? ''
  }
  return [...text].slice(-2).join('')
}

interface CategorySheetProps {
  open: boolean
  onClose: () => void
  category: Category | null
  /** Todas as categorias ativas (para checar nome repetido). */
  all: Category[]
  /** Quantos lançamentos usam esta categoria. */
  usage: number
  defaultKind?: CategoryKind
}

/** Criar/editar categoria: nome, emoji, cor, tipo e palavras-chave. */
export function CategorySheet({ open, onClose, category, all, usage, defaultKind = 'expense' }: CategorySheetProps) {
  const [name, setName] = useState(category?.name ?? '')
  const [emoji, setEmoji] = useState(category?.emoji ?? '🏷️')
  const [color, setColor] = useState(category?.color ?? CATEGORY_COLORS[all.length % CATEGORY_COLORS.length])
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? defaultKind)
  const [keywords, setKeywords] = useState<string[]>(category?.keywords ?? [])
  const [keywordInput, setKeywordInput] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)

  const trimmed = name.trim()
  const duplicate = all.some((c) => c.id !== category?.id && normalize(c.name) === normalize(trimmed))
  const error = duplicate ? 'Já existe uma categoria com esse nome.' : null
  const canSave = trimmed.length > 0 && !duplicate && !saving
  const isOutros = category?.id === OUTROS_ID

  const addKeywords = (raw: string) => {
    const parts = raw
      .split(/[,;\n]/)
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean)
    if (!parts.length) return
    setKeywords((list) => {
      const seen = new Set(list.map(normalize))
      const next = [...list]
      for (const p of parts) {
        if (!seen.has(normalize(p))) {
          seen.add(normalize(p))
          next.push(p)
        }
      }
      return next
    })
    setKeywordInput('')
  }

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    try {
      const pending = keywordInput.trim() ? [...keywords, keywordInput.trim().toLowerCase()] : keywords
      await saveCategory({ id: category?.id, name: trimmed, emoji: emoji.trim() || '🏷️', color, kind, keywords: pending })
      toast({ title: category ? 'Categoria atualizada' : 'Categoria criada', description: `${emoji} ${trimmed}` })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!category) return
    await deleteCategory(category.id)
    toast({ title: 'Categoria excluída', description: usage ? `${usage} lançamentos agora aparecem em Outros.` : undefined })
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={category ? 'Editar categoria' : 'Nova categoria'}
      footer={
        confirmDelete ? (
          <div className="space-y-2">
            <p className="text-center text-small text-fg-muted">
              Excluir "{category?.name}"?{' '}
              {usage > 0 ? `${usage} ${usage === 1 ? 'lançamento passa' : 'lançamentos passam'} a aparecer em Outros.` : 'Nenhum lançamento usa esta categoria.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                Cancelar
              </Button>
              <Button variant="danger" onClick={remove}>
                Excluir
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            {category && !isOutros && (
              <Button variant="danger-soft" size="icon" aria-label="Excluir categoria" onClick={() => setConfirmDelete(true)}>
                <Trash2 />
              </Button>
            )}
            <Button block disabled={!canSave} onClick={save}>
              Salvar
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-5 pb-2">
        <div className="flex items-center gap-4">
          <CategoryAvatar category={{ emoji: emoji || '🏷️', color }} size="lg" />
          <div className="min-w-0">
            <p className="truncate text-h2">{trimmed || 'Sem nome'}</p>
            <p className="text-small text-fg-subtle">{kind === 'income' ? 'Entrada' : 'Gasto'}</p>
          </div>
        </div>

        <Field label="Nome" error={error}>
          {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Pets" maxLength={40} disabled={isOutros} />}
        </Field>

        <Segmented
          aria-label="Tipo"
          size="sm"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'expense', label: 'Gasto' },
            { value: 'income', label: 'Entrada' },
          ]}
        />

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-small font-medium text-fg-muted">Emoji</p>
            <Input
              aria-label="Emoji personalizado"
              value={emoji}
              onChange={(e) => setEmoji(lastGrapheme(e.target.value))}
              className="h-9 w-16 px-0 text-center text-lg"
            />
          </div>
          <div className="grid grid-cols-8 gap-1.5">
            {EMOJI_SUGGESTIONS.map((e) => (
              <button
                key={e}
                type="button"
                aria-label={`Emoji ${e}`}
                aria-pressed={emoji === e}
                onClick={() => setEmoji(e)}
                className={cn('grid aspect-square place-items-center rounded-md text-xl transition-colors', emoji === e ? 'bg-surface-2 ring-2 ring-accent' : 'bg-surface hover:bg-surface-2')}
              >
                {e}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-small font-medium text-fg-muted">Cor</p>
          <div className="grid grid-cols-8 gap-2">
            {CATEGORY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Cor ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={cn('aspect-square rounded-full transition-transform', color === c ? 'scale-90 ring-2 ring-fg ring-offset-2 ring-offset-elevated' : 'hover:scale-95')}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-small font-medium text-fg-muted">Palavras-chave</p>
          <p className="text-caption text-fg-subtle">
            Quando você digita uma dessas palavras na entrada rápida, o app escolhe esta categoria. Ele também aprende sozinho quando você corrige uma categoria.
          </p>
          {keywords.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {keywords.map((k) => (
                <span key={k} className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-surface pr-1 pl-3 text-small">
                  {k}
                  <button
                    type="button"
                    aria-label={`Remover ${k}`}
                    onClick={() => setKeywords((list) => list.filter((x) => x !== k))}
                    className="grid size-6 place-items-center rounded-full text-fg-subtle hover:bg-surface-2 hover:text-fg"
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <Input
              aria-label="Nova palavra-chave"
              value={keywordInput}
              onChange={(e) => {
                const v = e.target.value
                if (/[,;]/.test(v)) addKeywords(v)
                else setKeywordInput(v)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addKeywords(keywordInput)
                }
              }}
              enterKeyHint="done"
              placeholder="Ex.: ração, petshop"
              className="h-11"
            />
            <Button variant="secondary" size="icon" aria-label="Adicionar palavra-chave" disabled={!keywordInput.trim()} onClick={() => addKeywords(keywordInput)}>
              <Plus />
            </Button>
          </div>
        </div>
      </div>
    </Sheet>
  )
}
