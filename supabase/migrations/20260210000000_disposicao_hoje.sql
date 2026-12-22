-- Página «Hoje» personalizável: módulos que o médico escolhe, a ordem e a coluna de cada um,
-- e uma nota rápida pessoal. Uma linha por membro (logo, por espaço). Só o próprio lê e altera.
create table if not exists public.disposicao_hoje (
  membro_id uuid primary key references public.membros(id) on delete cascade,
  layout jsonb not null default '{}'::jsonb,
  nota text not null default '' check (char_length(nota) <= 4000),
  atualizado_em timestamptz not null default now(),
  constraint disposicao_hoje_layout_objeto check (jsonb_typeof(layout) = 'object'),
  constraint disposicao_hoje_layout_tamanho check (pg_column_size(layout) <= 16384)
);

alter table public.disposicao_hoje enable row level security;

create or replace function public.e_meu_membro(p_membro uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.membros m where m.id = p_membro and m.user_id = (select auth.uid())
  );
$$;
revoke all on function public.e_meu_membro(uuid) from public, anon;
grant execute on function public.e_meu_membro(uuid) to authenticated;

create policy disposicao_hoje_ler on public.disposicao_hoje for select to authenticated
  using (public.e_meu_membro(membro_id));
create policy disposicao_hoje_criar on public.disposicao_hoje for insert to authenticated
  with check (public.e_meu_membro(membro_id));
create policy disposicao_hoje_alterar on public.disposicao_hoje for update to authenticated
  using (public.e_meu_membro(membro_id)) with check (public.e_meu_membro(membro_id));

revoke all on public.disposicao_hoje from anon, authenticated;
grant select, insert, update on public.disposicao_hoje to authenticated;
