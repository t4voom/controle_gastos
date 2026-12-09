import { pbkdf2Sync } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGasHarness, TEST_SETUP_KEY, type GasHarness, type GasResponse } from './gas-harness'

const OWNER = { name: 'Gustavo', email: 'gus@example.com', password: 'senha-do-dono-1' }
const MEMBER = { name: 'Ana', email: 'ana@example.com', password: 'senha-da-ana-1' }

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
let session: string
let ownerId: string
const code = (r: GasResponse) => (r.error as { code: string } | undefined)?.code
const post = (body: Record<string, unknown>) => gas.doPost(body)
const push = (changes: Record<string, unknown[]>, s = session) => post({ session: s, action: 'push', changes })
const pull = (since?: string, s = session) => post({ session: s, action: 'pull', ...(since ? { since } : {}) })
const setupOwner = (over: Record<string, unknown> = {}) => post({ action: 'auth.setup', setupKey: TEST_SETUP_KEY, ...OWNER, ...over })
const login = (email: string, password: string) => post({ action: 'auth.login', email, password })

/** Dono cria convite e a pessoa aceita. Devolve a resposta do aceite. */
function inviteMember(person = MEMBER) {
  const invite = post({ session, action: 'people.invite' })
  expect(invite.ok).toBe(true)
  return post({ action: 'auth.accept', code: invite.code, ...person })
}

beforeEach(() => {
  gas = createGasHarness()
  const r = setupOwner()
  expect(r.ok).toBe(true)
  session = r.session as string
  ownerId = (r.user as { id: string }).id
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Code.gs — status e requisições', () => {
  it('GET mostra só o status público, sem dados', () => {
    const r = gas.doGet({ action: 'pull' })
    expect(r).toMatchObject({ ok: true, app: 'controle-gastos', spreadsheetName: 'Meus Gastos', needsSetup: false, setupKeyReady: true })
    expect(r.data).toBeUndefined()
    expect(gas.ss.getSheetByName('Lancamentos')).toBeNull()
  })

  it('planilha nova: status pede a conta do dono', () => {
    gas = createGasHarness()
    expect(post({ action: 'status' })).toMatchObject({ ok: true, needsSetup: true, setupKeyReady: true })
    gas = createGasHarness({ setupKey: null })
    expect(post({ action: 'status' })).toMatchObject({ needsSetup: true, setupKeyReady: false })
  })

  it('sem sessão, sessão adulterada ou o antigo token respondem UNAUTHORIZED', () => {
    const forged = session.replace(/\.[^.]+$/, '.assinaturaFalsa')
    const otherUser = session.replace(ownerId, 'u000000000000')
    for (const r of [
      post({ action: 'pull' }),
      post({ action: 'ping', session: 'qualquer' }),
      post({ action: 'push', token: TEST_SETUP_KEY, changes: {} }),
      pull(undefined, forged),
      pull(undefined, otherUser),
    ]) {
      expect(r.ok).toBe(false)
      expect(code(r)).toBe('UNAUTHORIZED')
    }
  })

  it('JSON inválido e ação desconhecida', () => {
    expect(code(gas.doPost('isso não é json'))).toBe('BAD_REQUEST')
    expect(code(post({ session, action: 'xyz' }))).toBe('BAD_REQUEST')
    expect(code(post({ action: 'constructor' }))).toBe('BAD_REQUEST')
  })
})

describe('Code.gs — conta do dono', () => {
  it('exige a chave de configuração (aceita minúsculas e sem traços)', () => {
    gas = createGasHarness()
    expect(code(setupOwner({ setupKey: 'errada' }))).toBe('BAD_SETUP_KEY')
    const r = setupOwner({ setupKey: TEST_SETUP_KEY.toLowerCase().replace(/-/g, ' ') })
    expect(r.ok).toBe(true)
    expect(r.user).toEqual({ id: expect.stringMatching(/^u[0-9a-f]{12}$/), name: 'Gustavo', email: 'gus@example.com', role: 'owner' })
    expect(r.people).toEqual([{ id: (r.user as { id: string }).id, name: 'Gustavo', role: 'owner', removed: false, email: 'gus@example.com' }])
  })

  it('sem chave gerada pede para rodar setup; só um dono por planilha', () => {
    gas = createGasHarness({ setupKey: null })
    expect(code(setupOwner())).toBe('NO_SETUP_KEY')
    gas = createGasHarness()
    setupOwner()
    expect(code(setupOwner({ email: 'outro@example.com' }))).toBe('ALREADY_SETUP')
  })

  it('valida nome, e-mail e senha', () => {
    gas = createGasHarness()
    expect(code(setupOwner({ password: 'curta' }))).toBe('WEAK_PASSWORD')
    expect(code(setupOwner({ email: 'sem-arroba' }))).toBe('BAD_REQUEST')
    expect(code(setupOwner({ name: '   ' }))).toBe('BAD_REQUEST')
  })

  it('erra a chave 10 vezes → bloqueia por um tempo', () => {
    gas = createGasHarness()
    for (let i = 0; i < 10; i++) expect(code(setupOwner({ setupKey: 'x' }))).toBe('BAD_SETUP_KEY')
    expect(code(setupOwner())).toBe('TOO_MANY_ATTEMPTS')
  })

  it('senha guardada só como PBKDF2 com sal (nada em texto puro)', () => {
    const users = JSON.parse(gas.properties.get('CONTAS')!) as Record<string, { salt: string; hash: string; iter: number }>
    const user = users[ownerId]
    expect(user.hash).toBe(pbkdf2Sync(OWNER.password, user.salt, user.iter, 32, 'sha256').toString('base64'))
    expect(user.salt).toHaveLength(24)
    const everything = [...gas.properties.values()].join('\n')
    expect(everything).not.toContain(OWNER.password)
  })

  it('setup() mostra a chave; sem chave, gera uma nova', () => {
    gas.run('setup')
    expect(gas.logs.join('\n')).toContain(`Chave de configuração: ${TEST_SETUP_KEY}`)
    gas = createGasHarness({ setupKey: null })
    gas.run('setup')
    const key = gas.properties.get('CHAVE_CONFIGURACAO')!
    expect(key).toMatch(/^([A-HJ-NP-Z2-9]{4}-){4}[A-HJ-NP-Z2-9]{4}$/)
    expect(gas.logs.join('\n')).toContain(key)
    gas.run('setup')
    expect(gas.properties.get('CHAVE_CONFIGURACAO')).toBe(key)
  })
})

describe('Code.gs — entrar e sessões', () => {
  it('entra com e-mail (sem diferenciar maiúsculas) e senha', () => {
    const r = login('  GUS@Example.com ', OWNER.password)
    expect(r.ok).toBe(true)
    expect(pull(undefined, r.session as string).ok).toBe(true)
  })

  it('senha errada e e-mail desconhecido dão a mesma resposta', () => {
    expect(code(login(OWNER.email, 'senha-errada'))).toBe('BAD_LOGIN')
    expect(code(login('ninguem@example.com', 'senha-errada'))).toBe('BAD_LOGIN')
  })

  it('5 senhas erradas → bloqueia aquele e-mail por 15 minutos', () => {
    for (let i = 0; i < 5; i++) login(OWNER.email, 'errada-' + i)
    expect(code(login(OWNER.email, OWNER.password))).toBe('TOO_MANY_ATTEMPTS')
  })

  it('planilha sem dono: entrar avisa que falta configurar', () => {
    gas = createGasHarness()
    expect(code(login(OWNER.email, OWNER.password))).toBe('NOT_SETUP')
  })

  it('sessão é renovada depois de 30 dias e expira depois de um ano', () => {
    expect(post({ session, action: 'ping' }).session).toBeUndefined()
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 31 * 86400000)
    const renewed = post({ session, action: 'ping' })
    expect(renewed.ok).toBe(true)
    expect(typeof renewed.session).toBe('string')
    expect(renewed.session).not.toBe(session)
    vi.spyOn(Date, 'now').mockReturnValue(now + 366 * 86400000)
    expect(code(post({ session, action: 'ping' }))).toBe('UNAUTHORIZED')
    expect(post({ session: renewed.session, action: 'ping' }).ok).toBe(true)
  })

  it('trocar a senha derruba as outras sessões e devolve uma nova', () => {
    const other = login(OWNER.email, OWNER.password).session as string
    expect(code(post({ session, action: 'auth.changePassword', current: 'errada', password: 'nova-senha-123' }))).toBe('BAD_LOGIN')
    const r = post({ session, action: 'auth.changePassword', current: OWNER.password, password: 'nova-senha-123' })
    expect(r.ok).toBe(true)
    expect(code(pull(undefined, other))).toBe('UNAUTHORIZED')
    expect(code(pull(undefined, session))).toBe('UNAUTHORIZED')
    expect(pull(undefined, r.session as string).ok).toBe(true)
    expect(login(OWNER.email, 'nova-senha-123').ok).toBe(true)
  })

  it('esqueci a senha: a chave de configuração redefine', () => {
    expect(code(post({ action: 'auth.recover', setupKey: 'x', email: OWNER.email, password: 'outra-senha-1' }))).toBe('BAD_SETUP_KEY')
    expect(code(post({ action: 'auth.recover', setupKey: TEST_SETUP_KEY, email: 'x@y.com', password: 'outra-senha-1' }))).toBe('NO_ACCOUNT')
    const r = post({ action: 'auth.recover', setupKey: TEST_SETUP_KEY, email: OWNER.email, password: 'outra-senha-1' })
    expect(r.ok).toBe(true)
    expect(code(pull())).toBe('UNAUTHORIZED')
    expect(login(OWNER.email, 'outra-senha-1').ok).toBe(true)
  })

  it('auth.me devolve a pessoa e a lista de pessoas', () => {
    const r = post({ session, action: 'auth.me' })
    expect(r.user).toMatchObject({ id: ownerId, role: 'owner' })
    expect(r.people).toHaveLength(1)
  })
})

describe('Code.gs — convites e pessoas', () => {
  it('convite: mostra quem convidou, cria a conta e vale uma vez só', () => {
    const invite = post({ session, action: 'people.invite' })
    expect(invite.code).toMatch(/^[A-HJ-NP-Z2-9]{32}$/)
    expect(post({ action: 'auth.inviteInfo', code: invite.code })).toMatchObject({ ok: true, kind: 'invite', invitedBy: 'Gustavo', spreadsheetName: 'Meus Gastos' })
    const r = post({ action: 'auth.accept', code: invite.code, ...MEMBER })
    expect(r.ok).toBe(true)
    expect(r.user).toMatchObject({ name: 'Ana', role: 'member' })
    expect(pull(undefined, r.session as string).ok).toBe(true)
    expect(code(post({ action: 'auth.accept', code: invite.code, ...MEMBER, email: 'b@example.com' }))).toBe('INVITE_INVALID')
    expect(code(post({ action: 'auth.inviteInfo', code: 'INEXISTENTE' }))).toBe('INVITE_INVALID')
  })

  it('o código não fica guardado, só o hash', () => {
    const invite = post({ session, action: 'people.invite' })
    expect(gas.properties.get('CONVITES')).not.toContain(invite.code as string)
  })

  it('convite vence em 7 dias', () => {
    const invite = post({ session, action: 'people.invite' })
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 8 * 86400000)
    expect(code(post({ action: 'auth.accept', code: invite.code, ...MEMBER }))).toBe('INVITE_INVALID')
  })

  it('e-mail que já tem conta não usa convite; só o dono convida', () => {
    const invite = post({ session, action: 'people.invite' })
    expect(code(post({ action: 'auth.accept', code: invite.code, ...MEMBER, email: OWNER.email }))).toBe('EMAIL_TAKEN')
    const member = inviteMember()
    expect(code(post({ session: member.session, action: 'people.invite' }))).toBe('FORBIDDEN')
    expect(code(post({ session: member.session, action: 'people.remove', userId: ownerId }))).toBe('FORBIDDEN')
  })

  it('lista de pessoas: e-mails e convites pendentes só para o dono', () => {
    const member = inviteMember()
    const pending = post({ session, action: 'people.invite' })
    const forOwner = post({ session, action: 'people.list' })
    expect((forOwner.people as { name: string; email?: string }[]).map((p) => [p.name, p.email])).toEqual([
      ['Gustavo', OWNER.email],
      ['Ana', MEMBER.email],
    ])
    expect(forOwner.invites).toHaveLength(1)
    const forMember = post({ session: member.session, action: 'people.list' })
    expect((forMember.people as { email?: string }[])[0].email).toBeUndefined()
    expect(forMember.invites).toBeUndefined()
    const id = (pending.invites as { id: string }[])[0].id
    expect(post({ session, action: 'people.cancelInvite', id }).invites).toHaveLength(0)
  })

  it('remover a pessoa derruba a sessão dela; convidar de novo reativa a mesma conta', () => {
    const member = inviteMember()
    const memberId = (member.user as { id: string }).id
    const r = post({ session, action: 'people.remove', userId: memberId })
    expect(r.ok).toBe(true)
    expect((r.people as { id: string; removed: boolean }[]).find((p) => p.id === memberId)?.removed).toBe(true)
    expect(code(pull(undefined, member.session as string))).toBe('UNAUTHORIZED')
    expect(code(login(MEMBER.email, MEMBER.password))).toBe('BAD_LOGIN')
    expect(code(post({ session, action: 'people.remove', userId: ownerId }))).toBe('BAD_REQUEST')
    const again = inviteMember({ ...MEMBER, name: 'Ana Clara' })
    expect(again.user).toMatchObject({ id: memberId, name: 'Ana Clara' })
  })

  it('link para redefinir a senha de outra pessoa', () => {
    const member = inviteMember()
    const memberId = (member.user as { id: string }).id
    const link = post({ session, action: 'people.resetLink', userId: memberId })
    expect(post({ action: 'auth.inviteInfo', code: link.code })).toMatchObject({ kind: 'reset', name: 'Ana', email: MEMBER.email })
    const r = post({ action: 'auth.accept', code: link.code, password: 'senha-nova-ana' })
    expect(r.user).toMatchObject({ id: memberId })
    expect(code(pull(undefined, member.session as string))).toBe('UNAUTHORIZED')
    expect(login(MEMBER.email, 'senha-nova-ana').ok).toBe(true)
    expect(code(post({ session, action: 'people.resetLink', userId: ownerId }))).toBe('BAD_REQUEST')
  })
})

describe('Code.gs — quem lançou', () => {
  it('o servidor marca o autor e a planilha mostra o nome', () => {
    const member = inviteMember()
    const memberId = (member.user as { id: string }).id
    push({ categories: [cat()], transactions: [tx()] })
    push({ transactions: [tx({ id: 't-2', description: 'Mercado' })] }, member.session as string)
    const rows = gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()
    expect(rows.map((r) => [r['Descrição'], r.Quem, r.autorId])).toEqual([
      ['Gasolina', 'Gustavo', ownerId],
      ['Mercado', 'Ana', memberId],
    ])
    const data = pull().data as { transactions: { id: string; authorId: string }[] }
    expect(data.transactions.find((t) => t.id === 't-2')?.authorId).toBe(memberId)
    expect((pull().people as unknown[]).length).toBe(2)
  })

  it('editar o lançamento de outra pessoa mantém o autor original', () => {
    const member = inviteMember()
    const memberId = (member.user as { id: string }).id
    push({ transactions: [tx()] }, member.session as string)
    push({ transactions: [tx({ amountCents: 9999, updatedAt: '2026-12-06T00:00:00.000Z' })] })
    expect(gas.ss.getSheetByName('Lancamentos')!.rowsAsObjects()[0]).toMatchObject({ Quem: 'Ana', autorId: memberId, Valor: 99.99 })
  })

  it('linha digitada na planilha é do dono; trocar o nome em "Quem" troca o autor', () => {
    const member = inviteMember()
    const memberId = (member.user as { id: string }).id
    push({ categories: [cat()], transactions: [tx()] })
    gas.userAppendRow('Lancamentos', { Data: '07/12/2026', 'Descrição': 'Pão', Valor: '8' })
    let list = (pull().data as { transactions: { description: string; authorId: string }[] }).transactions
    expect(list.find((t) => t.description === 'Pão')?.authorId).toBe(ownerId)
    gas.userEdit('Lancamentos', 2, 'Quem', 'ana')
    list = (pull().data as { transactions: { description: string; authorId: string }[] }).transactions
    expect(list.find((t) => t.description === 'Gasolina')?.authorId).toBe(memberId)
  })
})

describe('Code.gs — criação das abas', () => {
  it('ping cria as 5 abas com cabeçalhos, pt-BR e remove a aba padrão vazia', () => {
    const r = post({ session, action: 'ping' })
    expect(r.ok).toBe(true)
    expect(r.spreadsheetName).toBe('Meus Gastos')
    expect(r.user).toMatchObject({ id: ownerId, name: 'Gustavo' })
    expect(gas.ss.sheets.map((s) => s.name).sort()).toEqual(['Categorias', 'Config', 'Fixos', 'Lancamentos', 'Orcamentos'])
    expect(gas.ss.locale).toBe('pt_BR')
    const lanc = gas.ss.getSheetByName('Lancamentos')!
    expect(lanc.headers()).toEqual([
      'Data', 'Descrição', 'Valor', 'Tipo', 'Categoria', 'Pagamento', 'Parcela', 'Observação', 'Quem',
      'id', 'categoriaId', 'grupoParcelas', 'fixoId', 'autorId', 'createdAt', 'updatedAt', 'syncedAt', 'deleted',
    ])
    expect(lanc.frozenRows).toBe(1)
    expect(lanc.formats.get('2,1')).toBe('dd/mm/yyyy')
    expect(lanc.formats.get('2,3')).toBe('"R$" #,##0.00')
    expect(lanc.formats.get('2,7')).toBe('@')
    expect(lanc.conditionalRules).toHaveLength(1)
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
      transactions: [tx({ note: 'posto da esquina', recurringId: 'r-1', authorId: ownerId })],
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
    const sheet = gas.ss.getSheetByName('Lancamentos')!
    sheet.write(2, sheet.columnOf('syncedAt'), later)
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
    post({ session, action: 'ping' })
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
