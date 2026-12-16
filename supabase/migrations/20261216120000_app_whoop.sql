-- Whoop na conta do utente (app /app-v2).
-- app_whoop_ligacoes: a ligação (chaves de acesso cifradas pelo servidor). Sem
--   políticas: só o servidor (service role) lê e escreve; a app nunca vê as chaves.
-- app_whoop_registos: o histórico, em formato compacto (só os números usados).
--   O utente lê os seus; só o servidor escreve. Guarda-se 12 meses.
-- Ao desligar a Whoop, o servidor apaga a ligação e o histórico; ao apagar a
-- conta, apaga-se em cascata com o utilizador.

create table if not exists public.app_whoop_ligacoes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tokens_cifrados text not null,
  scopes text not null default '',
  corpo jsonb,
  ligada_em timestamptz not null default now(),
  sincronizada_em timestamptz,
  historico_desde timestamptz,
  atualizada_em timestamptz not null default now()
);
alter table public.app_whoop_ligacoes enable row level security;
revoke all on public.app_whoop_ligacoes from anon, authenticated;

create table if not exists public.app_whoop_registos (
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('recovery', 'sleep', 'cycle', 'workout')),
  whoop_id text not null,
  inicio timestamptz not null,
  dados jsonb not null,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, tipo, whoop_id)
);
create index if not exists app_whoop_registos_user_inicio on public.app_whoop_registos (user_id, tipo, inicio desc);
alter table public.app_whoop_registos enable row level security;
revoke insert, update, delete on public.app_whoop_registos from anon, authenticated;
drop policy if exists "whoop registos: ler os seus" on public.app_whoop_registos;
create policy "whoop registos: ler os seus" on public.app_whoop_registos
  for select to authenticated using (auth.uid() = user_id);

-- Limpeza diária (chamada pela tarefa diária do servidor): histórico > 12 meses.
create or replace function public.whoop_limpar_antigos() returns integer
language sql security definer set search_path = public as $$
  with d as (
    delete from public.app_whoop_registos where inicio < now() - interval '12 months' returning 1
  ) select count(*)::int from d;
$$;
revoke execute on function public.whoop_limpar_antigos() from public, anon, authenticated;
