-- Dados administrativos do utente e requisições de exames (MCDT) fora do SNS.
--
-- As requisições eletrónicas com comparticipação do SNS exigem software declarado conforme na SPMS
-- (como a prescrição). Aqui emite-se a requisição em PDF para particular, ADSE, seguros ou outros
-- subsistemas. Cada exame requisitado passa a "exame pedido", e fica nas pendências até ter resultado.

alter table public.utentes add column if not exists nif text check (nif is null or nif ~ '^[0-9]{9}$');
alter table public.utentes add column if not exists numero_sns text check (numero_sns is null or numero_sns ~ '^[0-9]{9}$');
alter table public.utentes add column if not exists subsistema text check (length(subsistema) <= 120);
alter table public.utentes add column if not exists numero_beneficiario text check (length(numero_beneficiario) <= 40);

create table public.requisicoes (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  utente_id uuid not null references public.utentes(id) on delete cascade,
  autor_id uuid not null references public.membros(id),
  entidade text not null check (entidade in ('particular', 'adse', 'seguro', 'outro')),
  entidade_nome text check (length(entidade_nome) <= 120),
  numero_beneficiario text check (length(numero_beneficiario) <= 40),
  exames jsonb not null check (jsonb_typeof(exames) = 'array' and jsonb_array_length(exames) between 1 and 40),
  informacao_clinica text check (length(informacao_clinica) <= 2000),
  urgente boolean not null default false,
  cabecalho jsonb not null default '{}'::jsonb,
  emitida_em timestamptz not null default now()
);
create index on public.requisicoes (utente_id, emitida_em desc);
alter table public.requisicoes enable row level security;

create trigger requisicoes_mesmo_espaco before insert on public.requisicoes
  for each row execute function public.tg_mesmo_espaco();

-- Mesmo acesso que os documentos clínicos: quem emitiu e os clínicos que seguem o utente.
-- Só profissionais clínicos que seguem o utente emitem.
create policy requisicoes_ler on public.requisicoes for select to authenticated
  using (public.pode_ver_documento_linha(espaco_id, autor_id, utente_id));
create policy requisicoes_emitir on public.requisicoes for insert to authenticated
  with check (public.clinico_que_segue(espaco_id, utente_id) and autor_id = (public.meu_membro(espaco_id)).id);
-- Sem UPDATE nem DELETE: a requisição fica como foi entregue.

-- Cada exame requisitado entra nos exames pedidos (pendências até haver resultado).
create or replace function public.tg_requisicao_pedidos()
returns trigger language plpgsql security definer set search_path = public as $$
declare e jsonb;
begin
  for e in select * from jsonb_array_elements(new.exames) loop
    insert into public.pedidos_exame (espaco_id, utente_id, autor_id, descricao, pedido_em)
    values (new.espaco_id, new.utente_id, new.autor_id, left(coalesce(e->>'nome', 'Exame'), 300),
            (new.emitida_em at time zone 'Europe/Lisbon')::date);
  end loop;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (new.espaco_id, auth.uid(), 'requisicao_emitida', new.id::text,
          jsonb_build_object('utente', new.utente_id, 'exames', jsonb_array_length(new.exames)));
  return new;
end $$;
revoke execute on function public.tg_requisicao_pedidos() from public, anon, authenticated;
create trigger requisicoes_pedidos after insert on public.requisicoes
  for each row execute function public.tg_requisicao_pedidos();
