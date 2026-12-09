/**
 * Testa o supabase/schema.sql num Postgres de verdade (PGlite, em WASM),
 * com um esquema `auth` mínimo no lugar do Supabase Auth: a tabela
 * auth.users, a função auth.uid() e os papéis anon/authenticated.
 */
import { readFileSync } from 'node:fs'
import { PGlite, type Transaction } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'

const SQL = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
const ADMIN = 'eu@exemplo.com'
const schemaFor = (email: string) => SQL.replace("'SEU_EMAIL_AQUI'", `'${email}'`)

const AUTH_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  create schema auth;
  grant usage on schema auth to anon, authenticated;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb default '{}'::jsonb,
    raw_app_meta_data jsonb default '{"provider":"email"}'::jsonb,
    last_sign_in_at timestamptz
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant execute on function auth.uid() to anon, authenticated;
`

type Db = PGlite | Transaction
let db: PGlite

async function fresh(email = ADMIN) {
  db = new PGlite()
  await db.exec(AUTH_STUB)
  await db.exec(schemaFor(email))
}

/** Simula o Supabase Auth criando a conta (é ele quem insere em auth.users). */
async function signUp(email: string, meta: Record<string, unknown> = {}): Promise<string> {
  const res = await db.query<{ id: string }>(
    'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id',
    [email, JSON.stringify(meta)],
  )
  return res.rows[0].id
}

/** Roda como um usuário logado (ou anônimo), como chegam as chamadas da API. */
function as<T>(uid: string | null, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`)
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? ''])
    return fn(tx)
  })
}

async function rpc<T = unknown>(uid: string | null, call: string, params: unknown[] = []): Promise<T> {
  return as(uid, async (tx) => {
    const res = await tx.query<{ r: T }>(`select ${call} as r`, params)
    return res.rows[0].r
  })
}

async function count(sql: string, params: unknown[] = [], on: Db = db): Promise<number> {
  const res = await on.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)
  return res.rows[0].n
}

async function setupAdmin(): Promise<string> {
  return signUp(ADMIN, { name: 'Eu' })
}

async function invite(admin: string): Promise<string> {
  const res = await rpc<{ code: string }>(admin, 'public.create_invite()')
  return res.code
}

async function member(admin: string, email: string, name = 'Pessoa'): Promise<string> {
  return signUp(email, { name, invite_code: await invite(admin) })
}

/** O upsert que o PostgREST faz em `.upsert(rows, { onConflict: 'user_id,id' })`. */
async function upsertTx(tx: Transaction, row: Record<string, unknown>) {
  const cols = Object.keys(row)
  const values = cols.map((_, i) => `$${i + 1}`).join(', ')
  const updates = cols.map((c) => `${c} = excluded.${c}`).join(', ')
  return tx.query(
    `insert into public.transactions (${cols.join(', ')}) values (${values})
     on conflict (user_id, id) do update set ${updates}`,
    Object.values(row),
  )
}

const tx = (uid: string, over: Record<string, unknown> = {}) => ({
  user_id: uid,
  id: 'tx-1',
  date: '2026-12-01',
  description: 'Mercado',
  amount_cents: 1000,
  type: 'expense',
  category_id: 'cat-mercado',
  payment: 'pix',
  note: '',
  created_at: '2026-12-01T10:00:00.000Z',
  updated_at: '2026-12-01T10:00:00.000Z',
  deleted: false,
  ...over,
})

describe('schema.sql', () => {
  beforeEach(() => fresh())

  it('exige trocar o e-mail do administrador', async () => {
    const pg = new PGlite()
    await pg.exec(AUTH_STUB)
    await expect(pg.exec(SQL)).rejects.toThrow(/Troque SEU_EMAIL_AQUI/)
  })

  it('pode rodar de novo sem perder nada', async () => {
    const admin = await setupAdmin()
    await as(admin, (t) => upsertTx(t, tx(admin)))
    await db.exec(schemaFor('outro@exemplo.com'))
    expect(await count('public.transactions')).toBe(1)
    expect(await count('public.profiles')).toBe(1)
    const cfg = await db.query<{ admin_email: string }>('select admin_email from public.app_config')
    expect(cfg.rows[0].admin_email).toBe('outro@exemplo.com')
  })

  describe('criação de contas', () => {
    it('a primeira conta com o e-mail configurado vira administrador', async () => {
      expect(await rpc(null, 'public.app_status()')).toEqual({ needsSetup: true, maxUsers: 10 })
      const id = await signUp('EU@Exemplo.com', { name: '  Gustavo  ' })
      const p = await db.query('select name, email, role from public.profiles where id = $1', [id])
      expect(p.rows[0]).toEqual({ name: 'Gustavo', email: 'eu@exemplo.com', role: 'admin' })
      expect(await rpc(null, 'public.app_status()')).toEqual({ needsSetup: false, maxUsers: 10 })
    })

    it('recusa quem não tem convite, mesmo antes do administrador', async () => {
      await expect(signUp('estranho@exemplo.com')).rejects.toThrow(/INVITE_INVALID/)
      await setupAdmin()
      await expect(signUp('estranho@exemplo.com')).rejects.toThrow(/INVITE_INVALID/)
      await expect(signUp('x@exemplo.com', { invite_code: 'INVENTADO' })).rejects.toThrow(/INVITE_INVALID/)
      expect(await count('public.profiles')).toBe(1)
    })

    it('o e-mail do administrador não serve para uma segunda conta sem convite', async () => {
      await setupAdmin()
      await db.exec('delete from auth.users')
      await setupAdmin()
      await expect(signUp(ADMIN.toUpperCase())).rejects.toThrow()
    })

    it('convite vale uma vez, vira membro e o código não fica guardado', async () => {
      const admin = await setupAdmin()
      const code = await invite(admin)
      expect(await rpc(null, 'public.invite_info($1)', [code])).toMatchObject({ status: 'ok' })
      expect(await rpc(null, 'public.invite_info($1)', [` ${code.toLowerCase()} `])).toMatchObject({ status: 'ok' })

      const id = await signUp('ela@exemplo.com', { name: 'Ela', invite_code: code })
      const p = await db.query('select name, role from public.profiles where id = $1', [id])
      expect(p.rows[0]).toEqual({ name: 'Ela', role: 'member' })
      const u = await db.query<{ meta: Record<string, unknown> }>(
        'select raw_user_meta_data as meta from auth.users where id = $1',
        [id],
      )
      expect(u.rows[0].meta).toEqual({ name: 'Ela' })
      const inv = await db.query('select used_by from public.invites')
      expect(inv.rows[0]).toEqual({ used_by: id })

      expect(await rpc(null, 'public.invite_info($1)', [code])).toEqual({ status: 'used' })
      await expect(signUp('outra@exemplo.com', { invite_code: code })).rejects.toThrow(/INVITE_INVALID/)
    })

    it('convite vencido não serve', async () => {
      const admin = await setupAdmin()
      const code = await invite(admin)
      await db.exec(`update public.invites set expires_at = now() - interval '1 minute'`)
      expect(await rpc(null, 'public.invite_info($1)', [code])).toEqual({ status: 'expired' })
      await expect(signUp('ela@exemplo.com', { invite_code: code })).rejects.toThrow(/INVITE_INVALID/)
      expect(await rpc(null, 'public.invite_info($1)', ['NAOEXISTE'])).toEqual({ status: 'invalid' })
    })

    it('no máximo 10 pessoas, contando convites pendentes', async () => {
      const admin = await setupAdmin()
      for (let i = 1; i <= 8; i++) await member(admin, `p${i}@exemplo.com`)
      const last = await invite(admin)
      await expect(invite(admin)).rejects.toThrow(/TOO_MANY_PEOPLE/)
      await signUp('p9@exemplo.com', { invite_code: last })
      expect(await count('public.profiles')).toBe(10)
      await expect(invite(admin)).rejects.toThrow(/TOO_MANY_PEOPLE/)

      // Mesmo com um convite que sobrou de antes (limite baixado depois).
      await db.exec('update public.app_config set max_users = 11')
      const extra = await invite(admin)
      await db.exec('update public.app_config set max_users = 10')
      expect(await rpc(null, 'public.invite_info($1)', [extra])).toEqual({ status: 'full' })
      await expect(signUp('p11@exemplo.com', { invite_code: extra })).rejects.toThrow(/TOO_MANY_PEOPLE/)
    })
  })

  describe('administração', () => {
    it('só o administrador convida, lista, remove e cancela', async () => {
      const admin = await setupAdmin()
      const ela = await member(admin, 'ela@exemplo.com')
      for (const call of [
        'public.create_invite()',
        'public.list_people()',
        `public.remove_person('${admin}')`,
        `public.cancel_invite(gen_random_uuid())`,
      ]) {
        await expect(rpc(ela, call)).rejects.toThrow(/FORBIDDEN|permission denied/)
        await expect(rpc(null, call)).rejects.toThrow(/permission denied/)
      }
      expect(await rpc(ela, 'public.cg_is_admin()')).toBe(false)
      expect(await rpc(admin, 'public.cg_is_admin()')).toBe(true)
    })

    it('lista pessoas e convites pendentes; cancela convite', async () => {
      const admin = await setupAdmin()
      await member(admin, 'ela@exemplo.com', 'Ela')
      await invite(admin)
      const list = await rpc<{ maxUsers: number; people: { email: string; role: string }[]; invites: { id: string }[] }>(
        admin,
        'public.list_people()',
      )
      expect(list.maxUsers).toBe(10)
      expect(list.people.map((p) => [p.email, p.role])).toEqual([
        [ADMIN, 'admin'],
        ['ela@exemplo.com', 'member'],
      ])
      expect(list.invites).toHaveLength(1)
      await rpc(admin, 'public.cancel_invite($1)', [list.invites[0].id])
      expect(await count('public.invites where used_at is null')).toBe(0)
    })

    it('remover apaga a conta e todos os dados dela', async () => {
      const admin = await setupAdmin()
      const ela = await member(admin, 'ela@exemplo.com')
      await as(ela, (t) => upsertTx(t, tx(ela)))
      await as(admin, (t) => upsertTx(t, tx(admin)))
      await expect(rpc(admin, 'public.remove_person($1)', [admin])).rejects.toThrow(/CANNOT_REMOVE_SELF/)
      await rpc(admin, 'public.remove_person($1)', [ela])
      expect(await count('auth.users')).toBe(1)
      expect(await count('public.profiles')).toBe(1)
      expect(await count('public.transactions')).toBe(1)
      expect(await count('public.invites where used_by is null')).toBe(1)
    })

    it('cada um muda o próprio nome e só lê o próprio perfil', async () => {
      const admin = await setupAdmin()
      const ela = await member(admin, 'ela@exemplo.com')
      await rpc(ela, 'public.set_my_name($1)', ['  Maria  '])
      expect(await as(ela, (t) => count('public.profiles', [], t))).toBe(1)
      const own = await as(ela, (t) => t.query('select name from public.profiles'))
      expect(own.rows).toEqual([{ name: 'Maria' }])
      await expect(as(ela, (t) => t.query(`update public.profiles set role = 'admin'`))).rejects.toThrow(
        /permission denied/,
      )
      await expect(as(null, (t) => t.query('select * from public.profiles'))).rejects.toThrow(/permission denied/)
      await expect(as(ela, (t) => t.query('select * from public.invites'))).rejects.toThrow(/permission denied/)
      await expect(as(ela, (t) => t.query('select * from public.app_config'))).rejects.toThrow(/permission denied/)
    })
  })

  describe('dados', () => {
    let admin: string
    let ela: string
    beforeEach(async () => {
      admin = await setupAdmin()
      ela = await member(admin, 'ela@exemplo.com')
    })

    it('cada um só vê e altera os próprios registros', async () => {
      await as(admin, (t) => upsertTx(t, tx(admin)))
      await as(ela, (t) => upsertTx(t, tx(ela, { description: 'Dela' })))
      const mine = await as(ela, (t) => t.query<{ description: string }>('select description from public.transactions'))
      expect(mine.rows).toEqual([{ description: 'Dela' }])

      await expect(as(ela, (t) => upsertTx(t, tx(admin, { id: 'tx-2' })))).rejects.toThrow(/row-level security/)
      const upd = await as(ela, (t) => t.query(`update public.transactions set description = 'x' where user_id = $1`, [admin]))
      expect(upd.affectedRows).toBe(0)
      await expect(as(ela, (t) => t.query('delete from public.transactions'))).rejects.toThrow(/permission denied/)
      await expect(as(null, (t) => t.query('select * from public.transactions'))).rejects.toThrow(/permission denied/)

      const all = await db.query<{ description: string }>('select description from public.transactions order by description')
      expect(all.rows.map((r) => r.description)).toEqual(['Dela', 'Mercado'])
    })

    it('user_id padrão é quem está logado; ids iguais em contas diferentes convivem', async () => {
      await as(ela, (t) =>
        t.query(
          `insert into public.categories (id, name, updated_at) values ('cat-mercado', 'Mercado', now())`,
        ),
      )
      await as(admin, (t) =>
        t.query(
          `insert into public.categories (id, name, updated_at) values ('cat-mercado', 'Mercado', now())`,
        ),
      )
      expect(await count('public.categories where id = $1', ['cat-mercado'])).toBe(2)
      expect(await count('public.categories where user_id = $1', [ela])).toBe(1)
    })

    it('o último a gravar vence também no servidor', async () => {
      await as(ela, (t) => upsertTx(t, tx(ela, { updated_at: '2026-12-01T12:00:00.000Z' })))
      const first = await db.query<{ synced_at: Date }>('select synced_at from public.transactions')

      // Aparelho que ficou offline manda uma edição mais antiga: ignorada.
      await as(ela, (t) =>
        upsertTx(t, tx(ela, { description: 'Velha', updated_at: '2026-12-01T11:00:00.000Z' })),
      )
      let row = await db.query<{ description: string; synced_at: Date }>(
        'select description, synced_at from public.transactions',
      )
      expect(row.rows[0].description).toBe('Mercado')
      expect(row.rows[0].synced_at).toEqual(first.rows[0].synced_at)

      // Edição mais nova: aplicada, e o carimbo do servidor anda.
      await as(ela, (t) =>
        upsertTx(
          t,
          tx(ela, {
            description: 'Nova',
            created_at: '2030-01-01T00:00:00.000Z',
            updated_at: '2026-12-01T13:00:00.000Z',
          }),
        ),
      )
      row = await db.query('select description, created_at, synced_at from public.transactions')
      expect(row.rows[0]).toMatchObject({
        description: 'Nova',
        created_at: new Date('2026-12-01T10:00:00.000Z'),
      })
      expect(row.rows[0].synced_at.getTime()).toBeGreaterThan(first.rows[0].synced_at.getTime())
    })

    it('synced_at é do servidor e serve de cursor', async () => {
      await as(ela, (t) => upsertTx(t, tx(ela, { synced_at: '2000-01-01T00:00:00Z' })))
      const r1 = await db.query<{ synced_at: Date }>('select synced_at from public.transactions')
      expect(r1.rows[0].synced_at.getFullYear()).toBeGreaterThan(2020)
      const cursor = r1.rows[0].synced_at.toISOString()

      expect(await as(ela, (t) => count('public.transactions where synced_at > $1', [cursor], t))).toBe(0)
      await as(ela, (t) => upsertTx(t, tx(ela, { id: 'tx-2' })))
      expect(await as(ela, (t) => count('public.transactions where synced_at > $1', [cursor], t))).toBe(1)
    })

    it('todas as tabelas aceitam o que o app manda', async () => {
      const now = '2026-12-01T10:00:00.000Z'
      await as(ela, async (t) => {
        await t.query(
          `insert into public.categories (user_id, id, name, emoji, color, kind, keywords, sort_order, created_at, updated_at, deleted)
           values ($1, 'cat-x', 'X', '🍕', '#ff0000', 'income', $2, 3, $3, $3, false)`,
          [ela, ['pizza', 'ifood'], now],
        )
        await t.query(
          `insert into public.budgets (user_id, id, category_id, amount_cents, created_at, updated_at, deleted)
           values ($1, 'b-1', 'cat-x', 50000, $2, $2, false)`,
          [ela, now],
        )
        await t.query(
          `insert into public.recurring (user_id, id, description, amount_cents, type, category_id, payment, day_of_month, start_month, end_month, active, created_at, updated_at, deleted)
           values ($1, 'r-1', 'Aluguel', 150000, 'expense', 'cat-casa', null, 31, '2026-01', null, true, $2, $2, false)`,
          [ela, now],
        )
        await t.query(
          `insert into public.settings (user_id, id, value, created_at, updated_at, deleted)
           values ($1, 'saldoInicial', '{"amountCents":-500}', $2, $2, false)`,
          [ela, now],
        )
        await upsertTx(t, tx(ela, { payment: null, installment_index: 2, installment_total: 3, group_id: 'g', recurring_id: 'r-1' }))
      })
      const cat = await db.query<{ keywords: string[] }>('select keywords from public.categories')
      expect(cat.rows[0].keywords).toEqual(['pizza', 'ifood'])
      const d = await db.query<{ date: unknown }>(`select to_char(date, 'YYYY-MM-DD') as date from public.transactions`)
      expect(d.rows[0].date).toBe('2026-12-01')
    })
  })
})
