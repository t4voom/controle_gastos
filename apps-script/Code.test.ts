import { beforeEach, describe, expect, it } from 'vitest'
import { createGasHarness, type GasHarness } from './gas-harness'

const TOKEN = 'segredo-de-teste-123'

const cat = (over: Record<string, unknown> = {}) => ({
  id: 'cat-transporte',
  name: 'Transporte',
  emoji: '⛽',
  color: '#3b82f6',
  kind: 'expense',
  keywords: ['gasolina', 'uber'],
  order: 2,
  createdAt: '2000-01-01T00:00:00.000Z',
  updatedAt: '2000-01-01T00:00:00.000Z',
  deleted: false,
  ...over,
})

const tx = (over: Record<string, unknown> = {}) => ({
  id: 't-1',
  date: '2026-12-05',
  description: 'Gasolina',
  amountCents: 2550,
  type: 'expense',
  categoryId: 'cat-transporte',
  payment: 'pix',
  installmentIndex: null,
  installmentTotal: null,
  groupId: null,
  recurringId: null,
  note: '',
  createdAt: '2026-12-05T10:00:00.000Z',
  updatedAt: '2026-12-05T10:00:00.000Z',
  deleted: false,
  ...over,
})

let gas: GasHarness
const push = (changes: Record<string, unknown[]>, token = TOKEN) => gas.doPost({ token, action: 'push', changes })
const pull = (since?: string) => gas.doGet({ token: TOKEN, action: 'pull', ...(since ? { since } : {}) })

beforeEach(() => {
  gas = createGasHarness({ token: TOKEN })
})

describe('Code.gs — segurança', () => {
  it('sem TOKEN configurado responde NO_TOKEN_CONFIGURED', () => {
    gas = createGasHarness({ token: null })
    const r = gas.doGet({ action: 'ping', token: 'x' })
    expect(r.ok).toBe(false)
    expect((r.error as { code: string }).code).toBe('NO_TOKEN_CONFIGURED')
  })

  it('token errado ou ausente responde UNAUTHORIZED', () => {
    for (const r of [gas.doGet({ action: 'ping', token: 'errado' }), gas.doGet({ action: 'ping' }), push({}, 'errado')]) {
      expect(r.ok).toBe(false)
      expect((r.error as { code: string }).code).toBe('UNAUTHORIZED')
    }
  })

  it('JSON inválido e ação desconhecida', () => {
    expect((gas.doPost('isso não é json').error as { code: string }).code).toBe('BAD_REQUEST')
    expect((gas.doPost({ token: TOKEN, action: 'xyz' }).error as { code: string }).code).toBe('BAD_REQUEST')
  })
})

describe('Code.gs — criação das abas', () => {
  it('ping cria as 5 abas com cabeçalhos, pt-BR e remove a aba padrão vazia', () => {
    const r = gas.doGet({ action: 'ping', token: TOKEN })
    expect(r.ok).toBe(true)
    expect(r.spreadsheetName).toBe('Meus Gastos')
    expect(gas.ss.sheets.map((s) => s.name).sort()).toEqual(['Categorias', 'Config', 'Fixos', 'Lancamentos', 'Orcamentos'])
    expect(gas.ss.locale).toBe('pt_BR')
    const lanc = gas.ss.getSheetByName('Lancamentos')!
    expect(lanc.headers()).toEqual([
      'Data', 'Descrição', 'Valor', 'Tipo', 'Categoria', 'Pagamento', 'Parcela', 'Observação',
      'id', 'categoriaId', 'grupoParcelas', 'fixoId', 'createdAt', 'updatedAt', 'syncedAt', 'deleted',
    ])
    expect(lanc.frozenRows).toBe(1)
    expect(lanc.formats.get('2,1')).toBe('dd/mm/yyyy')
    expect(lanc.formats.get('2,3')).toBe('"R$" #,##0.00')
    expect(lanc.formats.get('2,7')).toBe('@')
    expect(lanc.conditionalRules).toHaveLength(1)
  })

  it('setup() roda pelo editor e avisa sobre o token', () => {
    gas.run('setup')
    expect(gas.logs.join('\n')).toContain('Token configurado')
  })

  it('recria coluna que falta sem perder dados (e aceita colunas reordenadas)', () => {
    push({ categories: [cat()], transactions: [tx()] })
    const lanc = gas.ss.getSheetByName('Lancamentos')!
    // A pessoa apaga o cabeçalho "Observação".
    lanc.write(1, lanc.columnOf('Observação'), '')
    const r = pull()
    expect(r.ok).toBe(true)
    expect(lanc.headers()).toContain('Observação')
    expect((r.data as { transactions: unknown[] }).transactions).toHaveLength(1)
  })
})

describe('Code.gs — push e pull', () => {
  it('linhas legíveis: data BR, valor em reais, tipo e nome da categoria', () => {
    const r = push({ categories: [cat()], transactions: [tx(), tx({ id: 't-2', type: 'income', amountCents: 300000, description: 'Salário', payment: null, categoryId: 'cat-x' })] })
    expect(r.ok).toBe(true)
    expect(r.result).toEqual({ applied: 3, skipped: 0, invalid: 0 })
    const [row, income] = gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()
    expect(row.Data).toBeInstanceOf(Date)
    expect((row.Data as Date).getDate()).toBe(5)
    expect((row.Data as Date).getMonth()).toBe(11)
    expect(row.Valor).toBe(25.5)
    expect(row.Tipo).toBe('Gasto')
    expect(row.Categoria).toBe('Transporte')
    expect(row.Pagamento).toBe('Pix')
    expect(row.deleted).toBe(false)
    expect(income.Tipo).toBe('Entrada')
    expect(income.Pagamento).toBe('')
    // Checkbox só nas linhas com dados
    const sheet = gas.ss.getSheetByName('Lancamentos')!
    const delCol = sheet.columnOf('deleted')
    expect(sheet.validations.get(`2,${delCol}`)).toMatchObject({ requireCheckbox: [] })
    expect(sheet.validations.get(`10,${delCol}`)).toBeUndefined()
  })

  it('"1/3" na coluna Parcela continua texto (não vira data)', () => {
    push({ categories: [cat()], transactions: [tx({ installmentIndex: 1, installmentTotal: 3, groupId: 'g-1' })] })
    const [row] = gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()
    expect(row.Parcela).toBe('1/3')
    const back = (pull().data as { transactions: Record<string, unknown>[] }).transactions[0]
    expect(back).toMatchObject({ installmentIndex: 1, installmentTotal: 3, groupId: 'g-1' })
  })

  it('ida e volta preserva todos os campos', () => {
    const records = {
      categories: [cat()],
      transactions: [tx({ note: 'posto da esquina', recurringId: 'r-1' })],
      budgets: [{ id: 'budget-cat-transporte', categoryId: 'cat-transporte', amountCents: 50000, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', deleted: false }],
      recurring: [
        { id: 'r-1', description: 'Aluguel', amountCents: 150000, type: 'expense', categoryId: 'cat-transporte', payment: 'boleto', dayOfMonth: 5, startMonth: '2026-10', endMonth: null, active: true, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z', deleted: false },
      ],
      settings: [{ id: 'monthlyBudgetCents', value: '500000', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', deleted: false }],
    }
    expect(push(records).ok).toBe(true)
    const data = pull().data as Record<string, unknown[]>
    for (const table of Object.keys(records) as (keyof typeof records)[]) {
      expect(data[table]).toEqual(records[table])
    }
    expect(gas.ss.getSheetByName('Fixos')!.rowsAsObjects()[0]['Início']).toBe('10/2026')
    expect(gas.ss.getSheetByName('Orcamentos')!.rowsAsObjects()[0].Categoria).toBe('Transporte')
  })

  it('conflito: vence o updatedAt mais recente', () => {
    push({ transactions: [tx({ amountCents: 1000, updatedAt: '2026-12-05T12:00:00.000Z' })] })
    const older = push({ transactions: [tx({ amountCents: 2000, updatedAt: '2026-12-05T11:00:00.000Z' })] })
    expect(older.result).toMatchObject({ applied: 0, skipped: 1 })
    const newer = push({ transactions: [tx({ amountCents: 3000, updatedAt: '2026-12-05T13:00:00.000Z' })] })
    expect(newer.result).toMatchObject({ applied: 1 })
    const rows = gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()
    expect(rows).toHaveLength(1)
    expect(rows[0].Valor).toBe(30)
  })

  it('mesmo id repetido no lote: fica o mais recente', () => {
    push({ transactions: [tx({ amountCents: 1, updatedAt: '2026-12-05T13:00:00.000Z' }), tx({ amountCents: 2, updatedAt: '2026-12-05T12:00:00.000Z' })] })
    expect(gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()[0].Valor).toBe(0.01)
  })

  it('registros inválidos são contados e ignorados', () => {
    const r = push({ transactions: [{ foo: 1 }, tx()] as unknown[] })
    expect(r.result).toMatchObject({ applied: 1, invalid: 1 })
  })

  it('soft delete: a linha continua, marcada como deleted', () => {
    push({ transactions: [tx()] })
    push({ transactions: [tx({ deleted: true, updatedAt: '2026-12-06T00:00:00.000Z' })] })
    const rows = gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()
    expect(rows).toHaveLength(1)
    expect(rows[0].deleted).toBe(true)
    expect((pull().data as { transactions: { deleted: boolean }[] }).transactions[0].deleted).toBe(true)
  })

  it('pull incremental: só o que mudou depois de `since`', () => {
    const first = push({ transactions: [tx()] })
    const since = first.serverTime as string
    expect((pull(since).data as { transactions: unknown[] }).transactions).toHaveLength(0)
    // garante serverTime posterior
    const later = new Date(Date.parse(since) + 5).toISOString()
    gas.ss.getSheetByName('Lancamentos')!.write(2, 15, later)
    expect((pull(since).data as { transactions: unknown[] }).transactions).toHaveLength(1)
  })

  it('protege contra injeção de fórmula', () => {
    push({ transactions: [tx({ description: '=IMPORTXML("http://mal.com")' })] })
    const [row] = gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()
    expect(row['Descrição']).toBe('=IMPORTXML("http://mal.com")')
    expect(gas.ss.getSheetByName('Lancamentos')!.formulas.size).toBe(0)
  })

  it('renomear categoria atualiza o nome nas outras abas', () => {
    push({ categories: [cat()], transactions: [tx(), tx({ id: 't-2' })] })
    push({ categories: [cat({ name: 'Locomoção', updatedAt: '2026-12-07T00:00:00.000Z' })] })
    const rows = gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()
    expect(rows.map((r) => r.Categoria)).toEqual(['Locomoção', 'Locomoção'])
  })

  it('muitas atualizações de uma vez (reescrita em bloco)', () => {
    const many = Array.from({ length: 40 }, (_, i) => tx({ id: `t-${i}`, amountCents: i + 1 }))
    push({ transactions: many })
    const updated = many.map((t) => ({ ...t, amountCents: 999, updatedAt: '2026-12-08T00:00:00.000Z' }))
    expect(push({ transactions: updated }).result).toMatchObject({ applied: 40 })
    expect(gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects().every((r) => r.Valor === 9.99)).toBe(true)
  })

  it('cresce a planilha quando passa do limite de linhas', () => {
    gas.doGet({ action: 'ping', token: TOKEN })
    gas.ss.getSheetByName('Lancamentos')!.maxRows = 5
    const many = Array.from({ length: 12 }, (_, i) => tx({ id: `t-${i}` }))
    expect(push({ transactions: many }).ok).toBe(true)
    expect(gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()).toHaveLength(12)
  })
})

describe('Code.gs — edições direto na planilha', () => {
  beforeEach(() => {
    push({ categories: [cat(), cat({ id: 'cat-lazer', name: 'Lazer', emoji: '🎉', order: 4 })], transactions: [tx()] })
  })

  it('editar o valor atualiza updatedAt e o app recebe', () => {
    const before = (pull().data as { transactions: { updatedAt: string }[] }).transactions[0].updatedAt
    gas.userEdit('Lancamentos', 2, 'Valor', 99.9)
    const t = (pull().data as { transactions: { amountCents: number; updatedAt: string }[] }).transactions[0]
    expect(t.amountCents).toBe(9990)
    expect(t.updatedAt > before).toBe(true)
  })

  it('trocar a categoria pelo nome troca o id', () => {
    gas.userEdit('Lancamentos', 2, 'Categoria', 'Lazer')
    const sheet = gas.ss.getSheetByName('Lancamentos')!
    expect(sheet.rowsAsObjects()[0].categoriaId).toBe('cat-lazer')
    expect((pull().data as { transactions: { categoryId: string }[] }).transactions[0].categoryId).toBe('cat-lazer')
  })

  it('linha nova digitada à mão ganha id e chega ao app', () => {
    gas.userAppendRow('Lancamentos', { Data: '07/12/2026', 'Descrição': 'Cinema', Valor: '40', Categoria: 'Lazer' })
    const rows = gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()
    expect(rows[1].id).toMatch(/[0-9a-f-]{36}/)
    expect(rows[1].Tipo).toBe('Gasto')
    const created = (pull().data as { transactions: Record<string, unknown>[] }).transactions.find((t) => t.description === 'Cinema')
    expect(created).toMatchObject({ date: '2026-12-07', amountCents: 4000, type: 'expense', categoryId: 'cat-lazer', deleted: false, payment: null })
  })

  it('linha colada sem id (sem onEdit) é reparada no pull', () => {
    const sheet = gas.ss.getSheetByName('Lancamentos')!
    sheet.write(3, sheet.columnOf('Descrição'), 'Pão')
    sheet.write(3, sheet.columnOf('Valor'), 8)
    sheet.write(3, sheet.columnOf('Data'), new Date(2026, 11, 8, 12))
    const list = (pull().data as { transactions: Record<string, unknown>[] }).transactions
    const pao = list.find((t) => t.description === 'Pão')
    expect(pao).toMatchObject({ amountCents: 800, date: '2026-12-08', categoryId: 'cat-outros' })
    expect(String(pao!.id)).toMatch(/[0-9a-f-]{36}/)
  })

  it('apagar o conteúdo da linha marca como excluída', () => {
    for (const h of ['Data', 'Descrição', 'Valor', 'Tipo', 'Categoria', 'Pagamento']) gas.userEdit('Lancamentos', 2, h, '')
    expect((pull().data as { transactions: { deleted: boolean }[] }).transactions[0].deleted).toBe(true)
  })

  it('marcar a caixa "deleted" exclui no app', () => {
    gas.userEdit('Lancamentos', 2, 'deleted', true)
    expect((pull().data as { transactions: { deleted: boolean }[] }).transactions[0].deleted).toBe(true)
  })

  it('edição em aba que não é do app é ignorada', () => {
    const other = gas.ss.insertSheet('Rascunho')
    other.write(1, 1, 'qualquer coisa')
    expect(() => gas.userEdit('Rascunho', 1, 'qualquer coisa', 'x')).not.toThrow()
  })
})
