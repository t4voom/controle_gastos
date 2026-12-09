-- ════════════════════════════════════════════════════════════════════
--  Controle de Gastos · esquema do Supabase
--
--  Como usar: Supabase › SQL Editor › New query › cole este arquivo
--  inteiro › troque SEU_EMAIL_AQUI (logo abaixo) › Run.
--
--  Pode rodar de novo quando o arquivo mudar: nada é apagado.
--
--  • Cada pessoa só enxerga e altera os próprios dados (Row Level Security).
--  • Contas novas só com convite do administrador (até 10 pessoas).
--  • O app funciona offline e sincroniza: "o último a gravar vence".
-- ════════════════════════════════════════════════════════════════════

-- TROQUE pelo e-mail da sua conta de administrador:
select set_config('cg.admin_email', 'SEU_EMAIL_AQUI', false);

do $$
begin
  if position('@' in current_setting('cg.admin_email')) = 0 then
    raise exception 'Troque SEU_EMAIL_AQUI pelo seu e-mail (no começo do arquivo) e rode de novo.';
  end if;
end $$;

-- ── Configuração geral (uma linha só) ─────────────────────────────────

create table if not exists public.app_config (
  id boolean primary key default true check (id),
  admin_email text not null,
  max_users int not null default 10 check (max_users between 1 and 1000)
);

insert into public.app_config (admin_email)
values (lower(trim(current_setting('cg.admin_email'))))
on conflict (id) do update set admin_email = excluded.admin_email;

alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;

-- ── Perfis e convites ─────────────────────────────────────────────────

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null default '',
  role text not null default 'member' check (role in ('admin', 'member')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
drop policy if exists "perfil próprio" on public.profiles;
create policy "perfil próprio" on public.profiles for select to authenticated using (id = auth.uid());

create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null
);

alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;

create or replace function public.cg_hash(code text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(upper(trim(coalesce(code, ''))), 'UTF8')), 'hex')
$$;

-- ── Tabelas de dados (uma linha por registro do app) ──────────────────
-- Chave (user_id, id): os ids vêm do app e as categorias padrão têm o
-- mesmo id para todo mundo. synced_at é do servidor: é o cursor do pull.

create table if not exists public.transactions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  date date not null,
  description text not null default '',
  amount_cents bigint not null default 0 check (amount_cents >= 0),
  type text not null default 'expense' check (type in ('expense', 'income')),
  category_id text not null default 'cat-outros',
  payment text check (payment in ('pix', 'credito', 'debito', 'dinheiro', 'boleto', 'outro')),
  installment_index int,
  installment_total int,
  group_id text,
  recurring_id text,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.categories (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  name text not null default '',
  emoji text not null default '📦',
  color text not null default '#71717a',
  kind text not null default 'expense' check (kind in ('expense', 'income')),
  keywords text[] not null default '{}',
  sort_order int not null default 999,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.budgets (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  category_id text not null,
  amount_cents bigint not null default 0 check (amount_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.recurring (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  description text not null default '',
  amount_cents bigint not null default 0 check (amount_cents >= 0),
  type text not null default 'expense' check (type in ('expense', 'income')),
  category_id text not null default 'cat-outros',
  payment text check (payment in ('pix', 'credito', 'debito', 'dinheiro', 'boleto', 'outro')),
  day_of_month int not null default 1 check (day_of_month between 1 and 31),
  start_month text not null,
  end_month text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.settings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  value text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Carimbo do servidor + "o último a gravar vence".
create or replace function public.cg_before_write() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    -- Edição mais antiga que a guardada (aparelho que ficou offline): ignora.
    if new.updated_at < old.updated_at then
      return null;
    end if;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['transactions', 'categories', 'budgets', 'recurring', 'settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    -- Sem DELETE: o app só marca como excluído (deleted = true).
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('drop policy if exists "dono" on public.%I', t);
    execute format(
      'create policy "dono" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('drop trigger if exists cg_before_write on public.%I', t);
    execute format(
      'create trigger cg_before_write before insert or update on public.%I for each row execute function public.cg_before_write()', t);
    execute format('create index if not exists %I on public.%I (user_id, synced_at)', t || '_synced', t);
  end loop;
end $$;

-- ── Contas novas: só com convite (ou o primeiro administrador) ────────

create or replace function public.cg_before_signup() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cfg public.app_config;
  total int;
  invite_id uuid;
begin
  select * into cfg from public.app_config where id;
  select count(*) into total from public.profiles;

  if total = 0 and cfg.admin_email is not null and lower(new.email) = cfg.admin_email then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('cg_role', 'admin');
    return new;
  end if;

  if total >= coalesce(cfg.max_users, 10) then
    raise exception 'TOO_MANY_PEOPLE';
  end if;

  update public.invites
     set used_at = now()
   where code_hash = public.cg_hash(new.raw_user_meta_data ->> 'invite_code')
     and used_at is null
     and expires_at > now()
  returning id into invite_id;

  if invite_id is null then
    raise exception 'INVITE_INVALID';
  end if;

  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('cg_role', 'member', 'cg_invite', invite_id);
  -- O código não fica guardado na conta.
  new.raw_user_meta_data := new.raw_user_meta_data - 'invite_code';
  return new;
end $$;

create or replace function public.cg_after_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, email, role)
  values (
    new.id,
    left(trim(coalesce(new.raw_user_meta_data ->> 'name', '')), 80),
    lower(coalesce(new.email, '')),
    coalesce(new.raw_app_meta_data ->> 'cg_role', 'member')
  )
  on conflict (id) do nothing;

  if new.raw_app_meta_data ? 'cg_invite' then
    update public.invites set used_by = new.id where id = (new.raw_app_meta_data ->> 'cg_invite')::uuid;
  end if;
  return new;
end $$;

drop trigger if exists cg_before_signup on auth.users;
create trigger cg_before_signup before insert on auth.users
  for each row execute function public.cg_before_signup();

drop trigger if exists cg_after_signup on auth.users;
create trigger cg_after_signup after insert on auth.users
  for each row execute function public.cg_after_signup();

-- ── Funções chamadas pelo app ─────────────────────────────────────────

create or replace function public.cg_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- Público: o app ainda não tem administrador?
create or replace function public.app_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'needsSetup', not exists (select 1 from public.profiles),
    'maxUsers', (select max_users from public.app_config where id)
  )
$$;

-- Público: o convite ainda vale? (Para a tela do convite explicar o motivo.)
create or replace function public.invite_info(code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  inv public.invites;
  total int;
  cap int;
begin
  select * into inv from public.invites where code_hash = public.cg_hash(code);
  if inv.id is null then return jsonb_build_object('status', 'invalid'); end if;
  if inv.used_at is not null then return jsonb_build_object('status', 'used'); end if;
  if inv.expires_at <= now() then return jsonb_build_object('status', 'expired'); end if;
  select count(*) into total from public.profiles;
  select max_users into cap from public.app_config where id;
  if total >= coalesce(cap, 10) then return jsonb_build_object('status', 'full'); end if;
  return jsonb_build_object('status', 'ok', 'expiresAt', inv.expires_at);
end $$;

create or replace function public.create_invite() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  code text;
  inv public.invites;
  taken int;
  cap int;
begin
  if not public.cg_is_admin() then raise exception 'FORBIDDEN'; end if;
  select max_users into cap from public.app_config where id;
  select (select count(*) from public.profiles)
       + (select count(*) from public.invites where used_at is null and expires_at > now())
    into taken;
  if taken >= coalesce(cap, 10) then raise exception 'TOO_MANY_PEOPLE'; end if;
  code := upper(replace(gen_random_uuid()::text, '-', ''));
  insert into public.invites (code_hash, created_by) values (public.cg_hash(code), auth.uid()) returning * into inv;
  return jsonb_build_object('id', inv.id, 'code', code, 'expiresAt', inv.expires_at);
end $$;

create or replace function public.list_people() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cg_is_admin() then raise exception 'FORBIDDEN'; end if;
  return jsonb_build_object(
    'maxUsers', (select max_users from public.app_config where id),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'email', p.email, 'role', p.role,
        'createdAt', p.created_at, 'lastSignInAt', u.last_sign_in_at
      ) order by p.created_at)
      from public.profiles p left join auth.users u on u.id = p.id
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'createdAt', i.created_at, 'expiresAt', i.expires_at) order by i.created_at)
      from public.invites i where i.used_at is null and i.expires_at > now()
    ), '[]'::jsonb)
  );
end $$;

-- Apaga a conta e, em cascata, todos os dados dela.
create or replace function public.remove_person(person uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.cg_is_admin() then raise exception 'FORBIDDEN'; end if;
  if person = auth.uid() then raise exception 'CANNOT_REMOVE_SELF'; end if;
  delete from auth.users where id = person;
end $$;

create or replace function public.cancel_invite(invite uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.cg_is_admin() then raise exception 'FORBIDDEN'; end if;
  delete from public.invites where id = invite and used_at is null;
end $$;

create or replace function public.set_my_name(new_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'FORBIDDEN'; end if;
  update public.profiles set name = left(trim(coalesce(new_name, '')), 80) where id = auth.uid();
end $$;

-- Quem pode chamar o quê.
revoke all on function public.cg_hash(text) from public, anon, authenticated;
revoke all on function public.cg_before_write() from public, anon, authenticated;
revoke all on function public.cg_before_signup() from public, anon, authenticated;
revoke all on function public.cg_after_signup() from public, anon, authenticated;
revoke all on function public.cg_is_admin() from public, anon;
revoke all on function public.app_status() from public;
revoke all on function public.invite_info(text) from public;
revoke all on function public.create_invite() from public, anon;
revoke all on function public.list_people() from public, anon;
revoke all on function public.remove_person(uuid) from public, anon;
revoke all on function public.cancel_invite(uuid) from public, anon;
revoke all on function public.set_my_name(text) from public, anon;

grant execute on function public.app_status() to anon, authenticated;
grant execute on function public.invite_info(text) to anon, authenticated;
grant execute on function public.cg_is_admin() to authenticated;
grant execute on function public.create_invite() to authenticated;
grant execute on function public.list_people() to authenticated;
grant execute on function public.remove_person(uuid) to authenticated;
grant execute on function public.cancel_invite(uuid) to authenticated;
grant execute on function public.set_my_name(text) to authenticated;

select 'Pronto! Agora crie a conta de administrador no app com ' || current_setting('cg.admin_email') as resultado;
