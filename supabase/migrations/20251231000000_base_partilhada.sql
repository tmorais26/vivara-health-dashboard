-- Base partilhada com a app do utente (já existente em produção, criada fora deste repositório).
-- Fica aqui para que a base de dados possa ser recriada do zero (testes automáticos e ambiente
-- de testes). Em produção não faz nada: só cria o que ainda não existir.
-- Extensões ativadas no painel do Supabase (agendamentos e pedidos HTTP a partir da base).
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $base$
begin
  if to_regtype('public.user_role') is null then
    create type public.user_role as enum ('physician', 'patient');
  end if;

  if to_regclass('public.profiles') is null then
    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      role public.user_role not null default 'patient',
      full_name text,
      created_at timestamptz not null default now(),
      invite_code text check (invite_code is null or char_length(invite_code) <= 64)
    );
    alter table public.profiles enable row level security;
    create policy profiles_select_own on public.profiles for select using (auth.uid() = id);
    create policy profiles_update_own on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
  end if;

  if to_regclass('public.consent_events') is null then
    create table public.consent_events (
      id bigint generated always as identity primary key,
      user_id uuid not null,
      consent_type text not null check (consent_type ~ '^(age_18|terms|privacy|health_data|marketing|wearable:[a-z0-9_-]+|share:[0-9a-f-]{36}|ai_reading|ai_nutricao)$'),
      action text not null check (action in ('granted', 'withdrawn')),
      doc_version text,
      checkbox_id text,
      text_hash text,
      lang text check (lang in ('pt', 'en')),
      ip inet,
      user_agent text,
      created_at timestamptz not null default now()
    );
    create index consent_events_user_idx on public.consent_events (user_id, consent_type, created_at desc);
    alter table public.consent_events enable row level security;
    create policy "own consents" on public.consent_events for select to authenticated
      using (user_id = (select auth.uid()));
  end if;

  if to_regclass('public.account_closures') is null then
    create table public.account_closures (
      id bigint generated always as identity primary key,
      user_id uuid not null,
      reason text not null check (reason in ('user_request', 'health_consent_withdrawn')),
      requested_at timestamptz not null default now(),
      export_until timestamptz not null default (now() + interval '90 days'),
      deleted_at timestamptz
    );
    create index account_closures_user_idx on public.account_closures (user_id);
    alter table public.account_closures enable row level security;
    create policy "own closures" on public.account_closures for select to authenticated
      using (user_id = (select auth.uid()));
  end if;

  if to_regclass('public.kv_store_5df0b8d4') is null then
    create table public.kv_store_5df0b8d4 (key text primary key, value jsonb not null);
    create index kv_store_5df0b8d4_key_idx on public.kv_store_5df0b8d4 (key text_pattern_ops);
    alter table public.kv_store_5df0b8d4 enable row level security;
  end if;

  if to_regclass('public.orientacoes_nutricionais') is null then
    create table public.orientacoes_nutricionais (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      versao int not null,
      estado text not null check (estado in ('gerado', 'em_validacao', 'validado', 'bloqueado')),
      conteudo jsonb not null,
      entrada jsonb not null,
      entrada_hash text not null,
      lang text not null default 'pt' check (lang in ('pt', 'en')),
      modelo text,
      versao_prompt text,
      gerado_em timestamptz not null default now(),
      conteudo_validado jsonb,
      editado boolean not null default false,
      observacao text,
      validado_por uuid references auth.users(id) on delete set null,
      validado_por_nome text,
      validado_em timestamptz,
      unique (user_id, versao)
    );
    create index orientacoes_user_idx on public.orientacoes_nutricionais (user_id, versao desc);
    alter table public.orientacoes_nutricionais enable row level security;
    create policy "ler as minhas orientacoes" on public.orientacoes_nutricionais for select to authenticated
      using (user_id = (select auth.uid()));
  end if;

  if to_regclass('public.pedidos_validacao_nutricao') is null then
    create table public.pedidos_validacao_nutricao (
      id uuid primary key default gen_random_uuid(),
      orientacao_id uuid not null references public.orientacoes_nutricionais(id) on delete cascade,
      user_id uuid not null references auth.users(id) on delete cascade,
      estado text not null default 'pendente' check (estado in ('pendente', 'concluido', 'cancelado')),
      pedido_em timestamptz not null default now(),
      concluido_em timestamptz,
      concluido_por uuid references auth.users(id) on delete set null
    );
    create unique index pedidos_um_pendente_por_versao on public.pedidos_validacao_nutricao (orientacao_id)
      where estado = 'pendente';
    alter table public.pedidos_validacao_nutricao enable row level security;
    create policy "ler os meus pedidos" on public.pedidos_validacao_nutricao for select to authenticated
      using (user_id = (select auth.uid()));
  end if;

  if to_regclass('public.orientacoes_auditoria') is null then
    create table public.orientacoes_auditoria (
      id bigint generated always as identity primary key,
      orientacao_id uuid,
      user_id uuid,
      ator_id uuid,
      acao text not null check (acao in ('gerado', 'bloqueado', 'saida_rejeitada', 'validacao_pedida', 'validado', 'editado')),
      detalhe jsonb,
      criado_em timestamptz not null default now()
    );
    create index orientacoes_auditoria_idx on public.orientacoes_auditoria (orientacao_id, criado_em);
    alter table public.orientacoes_auditoria enable row level security;
  end if;
end $base$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, role, full_name)
  values (new.id, 'patient', nullif(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function public.consent_events_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'consent_events é só de acréscimo: não se edita nem se apaga';
end $$;

create or replace function public.orientacoes_auditoria_imutavel()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'orientacoes_auditoria é só de acréscimo';
end $$;

create or replace function public.orientacoes_conteudo_imutavel()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.conteudo is distinct from old.conteudo or new.entrada is distinct from old.entrada
     or new.versao is distinct from old.versao or new.user_id is distinct from old.user_id then
    raise exception 'o conteúdo gerado e a entrada de uma versão não se alteram';
  end if;
  return new;
end $$;

create or replace function public.purge_closed_accounts()
returns integer language plpgsql security definer set search_path = public, auth as $$
declare n integer := 0; r record;
begin
  for r in select id, user_id from public.account_closures where deleted_at is null and export_until <= now() loop
    delete from auth.users where id = r.user_id;
    update public.account_closures set deleted_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

do $gat$
begin
  if not exists (select 1 from pg_trigger where tgname = 'on_auth_user_created') then
    create trigger on_auth_user_created after insert on auth.users
      for each row execute function public.handle_new_user();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'consent_events_no_update') then
    create trigger consent_events_no_update before update or delete on public.consent_events
      for each row execute function public.consent_events_immutable();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'orientacoes_conteudo_fixo') then
    create trigger orientacoes_conteudo_fixo before update on public.orientacoes_nutricionais
      for each row execute function public.orientacoes_conteudo_imutavel();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'orientacoes_auditoria_sem_alteracoes') then
    create trigger orientacoes_auditoria_sem_alteracoes before update or delete on public.orientacoes_auditoria
      for each row execute function public.orientacoes_auditoria_imutavel();
  end if;
end $gat$;
