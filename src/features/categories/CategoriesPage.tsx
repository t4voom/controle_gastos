import { motion } from 'framer-motion'
import { ChevronRight, Plus, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CategoryAvatar } from '@/components/app/category-avatar'
import { PageHeader } from '@/components/app/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { SkeletonList } from '@/components/ui/skeleton'
import { useCategories, useTransactions } from '@/db/hooks'
import type { Category, CategoryKind } from '@/domain/types'
import { tapSmall } from '@/styles/motion'
import { CategorySheet } from './CategorySheet'

export default function CategoriesPage() {
  const categories = useCategories()
  const txs = useTransactions()
  const [sheet, setSheet] = useState<{ open: boolean; session: number; category: Category | null; kind: CategoryKind }>({
    open: false,
    session: 0,
    category: null,
    kind: 'expense',
  })
  const open = (category: Category | null, kind: CategoryKind = 'expense') => setSheet((s) => ({ open: true, session: s.session + 1, category, kind }))

  const usage = useMemo(() => {
    const map = new Map<string, number>()
    for (const t of txs ?? []) map.set(t.categoryId, (map.get(t.categoryId) ?? 0) + 1)
    return map
  }, [txs])

  const groups: { kind: CategoryKind; title: string }[] = [
    { kind: 'expense', title: 'Gastos' },
    { kind: 'income', title: 'Entradas' },
  ]

  return (
    <>
      <PageHeader
        title="Categorias"
        actions={
          <Button size="icon" variant="accent-soft" aria-label="Nova categoria" onClick={() => open(null)}>
            <Plus />
          </Button>
        }
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 md:items-start md:gap-4">
        {groups.map((g) => {
          const list = categories?.filter((c) => c.kind === g.kind)
          return (
            <Card key={g.kind} className="px-4 pb-2">
              <CardTitle
                className="px-1"
                action={
                  <button type="button" className="flex items-center gap-1 text-small font-medium text-accent" onClick={() => open(null, g.kind)}>
                    <Plus className="size-4" /> Nova
                  </button>
                }
              >
                {g.title}
              </CardTitle>
              {!list ? (
                <SkeletonList rows={5} />
              ) : (
                <ul className="-mx-1">
                  {list.map((c) => {
                    const n = usage.get(c.id) ?? 0
                    const preview = c.keywords.slice(0, 4).join(', ')
                    return (
                      <li key={c.id}>
                        <motion.button
                          type="button"
                          whileTap={tapSmall}
                          onClick={() => open(c)}
                          className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left transition-colors hover:bg-surface"
                        >
                          <CategoryAvatar category={c} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-body font-medium">{c.name}</span>
                            <span className="block truncate text-small text-fg-subtle">
                              {preview ? `${preview}${c.keywords.length > 4 ? ` +${c.keywords.length - 4}` : ''}` : 'sem palavras-chave'}
                            </span>
                          </span>
                          {n > 0 && <span className="tabular shrink-0 text-caption text-fg-subtle">{n}</span>}
                          <ChevronRight className="size-4 shrink-0 text-fg-subtle" />
                        </motion.button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          )
        })}
      </div>

      <p className="mt-4 flex items-start gap-2 px-1 text-small text-fg-subtle">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-accent" />
        Quando a entrada rápida não reconhece algo, o lançamento vai para Outros. Toque na categoria da prévia para escolher a certa: o app aprende a palavra.
      </p>

      {categories && (
        <CategorySheet
          key={sheet.session}
          open={sheet.open}
          onClose={() => setSheet((s) => ({ ...s, open: false }))}
          category={sheet.category}
          all={categories}
          usage={sheet.category ? (usage.get(sheet.category.id) ?? 0) : 0}
          defaultKind={sheet.kind}
        />
      )}
    </>
  )
}
