/**
 * Dados de exemplo para conhecer o app. Tudo recebe ids com prefixo "demo-"
 * para poder ser removido depois sem tocar nos dados reais.
 */
import { makeDrafts } from '@/domain/installments'
import type { PaymentMethod, TxType } from '@/domain/types'
import { addDays, addMonthKey, currentMonth, todayISO } from '@/lib/dates'
import { budgetId, createTransactions, deleteRecurring, deleteTransactions, generateDueRecurring, saveRecurring, setBudget } from './mutations'
import { db, getMeta, setMeta } from './schema'

const PREFIX = 'demo-'
const BUDGETS_META = 'sample.budgets'

/** Gerador pseudoaleatório com semente (sempre os mesmos dados). */
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Template {
  description: string
  categoryId: string
  min: number
  max: number
  payments: PaymentMethod[]
  /** Chance por dia (0–1). */
  chance: number
}

const TEMPLATES: Template[] = [
  { description: 'Almoço', categoryId: 'cat-alimentacao', min: 22, max: 48, payments: ['pix', 'credito', 'debito'], chance: 0.55 },
  { description: 'Café', categoryId: 'cat-alimentacao', min: 6, max: 16, payments: ['pix', 'debito'], chance: 0.35 },
  { description: 'iFood', categoryId: 'cat-alimentacao', min: 38, max: 95, payments: ['credito'], chance: 0.18 },
  { description: 'Padaria', categoryId: 'cat-alimentacao', min: 9, max: 28, payments: ['pix', 'dinheiro'], chance: 0.2 },
  { description: 'Uber', categoryId: 'cat-transporte', min: 12, max: 38, payments: ['credito'], chance: 0.3 },
  { description: 'Gasolina', categoryId: 'cat-transporte', min: 120, max: 240, payments: ['credito', 'debito'], chance: 0.1 },
  { description: 'Estacionamento', categoryId: 'cat-transporte', min: 10, max: 25, payments: ['pix'], chance: 0.08 },
  { description: 'Mercado', categoryId: 'cat-mercado', min: 80, max: 420, payments: ['debito', 'credito'], chance: 0.16 },
  { description: 'Feira', categoryId: 'cat-mercado', min: 30, max: 75, payments: ['pix', 'dinheiro'], chance: 0.08 },
  { description: 'Farmácia', categoryId: 'cat-saude', min: 18, max: 130, payments: ['debito', 'credito'], chance: 0.06 },
  { description: 'Cinema', categoryId: 'cat-lazer', min: 38, max: 80, payments: ['credito'], chance: 0.05 },
  { description: 'Bar com amigos', categoryId: 'cat-lazer', min: 60, max: 160, payments: ['pix', 'credito'], chance: 0.06 },
  { description: 'Livro', categoryId: 'cat-educacao', min: 35, max: 90, payments: ['credito'], chance: 0.02 },
  { description: 'Presente', categoryId: 'cat-presentes', min: 50, max: 180, payments: ['pix', 'credito'], chance: 0.02 },
  { description: 'Produtos de limpeza', categoryId: 'cat-casa', min: 25, max: 70, payments: ['debito'], chance: 0.04 },
]

const RECURRING: { key: string; description: string; amount: number; type: TxType; categoryId: string; day: number; payment: PaymentMethod }[] = [
  { key: 'salario', description: 'Salário', amount: 6500, type: 'income', categoryId: 'cat-salario', day: 5, payment: 'pix' },
  { key: 'aluguel', description: 'Aluguel', amount: 1800, type: 'expense', categoryId: 'cat-casa', day: 5, payment: 'boleto' },
  { key: 'internet', description: 'Internet', amount: 119.9, type: 'expense', categoryId: 'cat-contas', day: 10, payment: 'debito' },
  { key: 'luz', description: 'Conta de luz', amount: 186.4, type: 'expense', categoryId: 'cat-contas', day: 12, payment: 'boleto' },
  { key: 'netflix', description: 'Netflix', amount: 55.9, type: 'expense', categoryId: 'cat-assinaturas', day: 15, payment: 'credito' },
  { key: 'spotify', description: 'Spotify', amount: 21.9, type: 'expense', categoryId: 'cat-assinaturas', day: 20, payment: 'credito' },
  { key: 'academia', description: 'Academia', amount: 119, type: 'expense', categoryId: 'cat-saude', day: 8, payment: 'credito' },
]

const BUDGETS: [string, number][] = [
  ['cat-alimentacao', 1200],
  ['cat-mercado', 1100],
  ['cat-transporte', 700],
  ['cat-lazer', 350],
  ['cat-assinaturas', 70],
]

export async function hasSampleData(): Promise<boolean> {
  const first = await db.transactions.where('id').startsWith(PREFIX).first()
  return Boolean(first && !first.deleted)
}

/** Cria ~2 meses e meio de lançamentos, fixos e orçamentos de exemplo. */
export async function loadSampleData(): Promise<number> {
  const rand = mulberry32(20261209)
  const today = todayISO()
  const start = addDays(today, -75)
  let seq = 0
  const newId = () => `${PREFIX}${Date.now().toString(36)}-${(seq++).toString(36)}`

  const drafts = []
  for (let d = start; d <= today; d = addDays(d, 1)) {
    for (const t of TEMPLATES) {
      if (rand() > t.chance) continue
      const amount = Math.round((t.min + rand() * (t.max - t.min)) * 100)
      drafts.push(
        ...makeDrafts(
          {
            date: d,
            description: t.description,
            amountCents: amount,
            type: 'expense',
            categoryId: t.categoryId,
            payment: t.payments[Math.floor(rand() * t.payments.length)],
            installments: 1,
          },
          newId,
        ),
      )
    }
  }
  // Uma compra parcelada.
  drafts.push(
    ...makeDrafts(
      { date: addDays(today, -40), description: 'Tênis de corrida', amountCents: 59970, type: 'expense', categoryId: 'cat-compras', payment: 'credito', installments: 3 },
      newId,
    ),
  )
  // Uma renda extra.
  drafts.push(
    ...makeDrafts(
      { date: addDays(today, -18), description: 'Freela de design', amountCents: 120000, type: 'income', categoryId: 'cat-renda-extra', payment: 'pix', installments: 1 },
      newId,
    ),
  )
  await createTransactions(drafts)

  const startMonth = addMonthKey(currentMonth(), -2)
  for (const r of RECURRING) {
    await saveRecurring({
      id: `${PREFIX}rec-${r.key}`,
      description: r.description,
      amountCents: Math.round(r.amount * 100),
      type: r.type,
      categoryId: r.categoryId,
      payment: r.payment,
      dayOfMonth: r.day,
      startMonth,
      endMonth: null,
      active: true,
    })
  }
  await generateDueRecurring(today)

  const created: string[] = []
  for (const [categoryId, amount] of BUDGETS) {
    const existing = await db.budgets.get(budgetId(categoryId))
    if (existing && !existing.deleted) continue
    await setBudget(categoryId, amount * 100)
    created.push(categoryId)
  }
  await setMeta(BUDGETS_META, created)
  return drafts.length
}

/** Remove (soft delete) tudo o que veio dos dados de exemplo. */
export async function removeSampleData(): Promise<number> {
  const txs = await db.transactions.filter((t) => !t.deleted && (t.id.startsWith(PREFIX) || Boolean(t.recurringId?.startsWith(PREFIX)))).toArray()
  await deleteTransactions(txs.map((t) => t.id))
  const recs = await db.recurring.where('id').startsWith(PREFIX).toArray()
  for (const r of recs) if (!r.deleted) await deleteRecurring(r.id)
  const budgets = (await getMeta<string[]>(BUDGETS_META)) ?? []
  for (const categoryId of budgets) await setBudget(categoryId, null)
  await setMeta(BUDGETS_META, [])
  return txs.length
}
