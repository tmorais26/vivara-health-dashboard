-- Painéis de exames do profissional: conjuntos de exames que ele próprio guarda (por exemplo
-- «Seguimento diabetes») para os voltar a pedir num clique na requisição. São escolhas do
-- profissional: a Vivara não propõe a composição dos painéis.

create table public.paineis_exames (
  id uuid primary key default gen_random_uuid(),
  membro_id uuid not null references public.membros(id) on delete cascade,
  nome text not null check (length(btrim(nome)) between 1 and 60),
  exames text[] not null check (cardinality(exames) between 1 and 40),
  criado_em timestamptz not null default now()
);
create index on public.paineis_exames (membro_id);
alter table public.paineis_exames enable row level security;

create policy paineis_exames_ler on public.paineis_exames for select to authenticated
  using (public.e_meu_membro(membro_id));
create policy paineis_exames_criar on public.paineis_exames for insert to authenticated
  with check (public.e_meu_membro(membro_id));
create policy paineis_exames_apagar on public.paineis_exames for delete to authenticated
  using (public.e_meu_membro(membro_id));
