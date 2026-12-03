-- Subscrição da Vivara paga pelo utente (Easypay: cartão ou débito direto).
-- Responsável: Vivara. Subcontratante: Easypay (trata o meio de pagamento; a
-- Vivara nunca vê o número do cartão nem o IBAN completo).
--
-- Os planos ficam desligados (ativo=false, sem preço) até a Vivara definir os
-- preços. Enquanto não houver um plano ativo, a app não pede pagamento.

create table if not exists public.app_planos (
  codigo text primary key check (codigo in ('mensal', 'anual')),
  frequencia text not null check (frequencia in ('1M', '1Y')),
  valor numeric(10, 2) check (valor is null or valor > 0),
  dias_teste integer not null default 14 check (dias_teste between 0 and 90),
  ativo boolean not null default false,
  ordem integer not null default 0,
  check (not ativo or valor is not null)
);

insert into public.app_planos (codigo, frequencia, valor, dias_teste, ativo, ordem) values
  ('mensal', '1M', null, 14, false, 1),
  ('anual', '1Y', null, 14, false, 2)
on conflict (codigo) do nothing;

alter table public.app_planos enable row level security;
drop policy if exists "planos ativos" on public.app_planos;
create policy "planos ativos" on public.app_planos for select to anon, authenticated using (ativo);

create table if not exists public.app_subscricoes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plano text not null references public.app_planos (codigo),
  -- pendente: checkout aberto; teste: cartão guardado, ainda sem cobrança;
  -- ativa: cobrada; em_falta: última cobrança falhou; cancelada: não renova.
  estado text not null default 'pendente' check (estado in ('pendente', 'teste', 'ativa', 'em_falta', 'cancelada')),
  easypay_id text unique,
  checkout_id text,
  metodo text,
  ultimos4 text,
  valor numeric(10, 2),
  inicio_cobranca timestamptz,
  proxima_cobranca timestamptz,
  em_falta_desde timestamptz,
  acesso_ate timestamptz,
  cancelada_em timestamptz,
  primeiro_pagamento_em timestamptz,
  verificada_em timestamptz,
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now()
);

alter table public.app_subscricoes enable row level security;
drop policy if exists "ler a sua" on public.app_subscricoes;
create policy "ler a sua" on public.app_subscricoes for select to authenticated
  using (user_id = (select auth.uid()));
-- Sem políticas de escrita: só o servidor (chave de serviço) altera.

-- Registo do que aconteceu (para suporte e prova). Sem dados do cartão.
create table if not exists public.app_subscricoes_eventos (
  id bigint generated always as identity primary key,
  user_id uuid,
  easypay_id text,
  tipo text not null,
  detalhe jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists app_subscricoes_eventos_user_idx on public.app_subscricoes_eventos (user_id);
alter table public.app_subscricoes_eventos enable row level security;
