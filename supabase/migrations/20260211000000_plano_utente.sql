-- Plano do utente: os passos que o médico combina na consulta (medicação ou suplemento, hábito,
-- análise a repetir, próxima consulta, outro). O utente vê-os na app e marca o que fez; o médico
-- vê o cumprimento na ficha.
--
-- Rascunho por IA (opcional, desligado por omissão): a IA só organiza em passos o que o próprio
-- profissional escreveu no diário da consulta. Não acrescenta tratamentos, doses nem datas. O
-- rascunho fica na fila «Validações», só visível ao autor, e nada chega ao utente sem aprovação.

-- 1) Opção da administração.
alter table public.espacos add column if not exists ia_plano boolean not null default false;
alter table public.espacos add column if not exists ia_plano_ligado_por uuid references auth.users(id);
alter table public.espacos add column if not exists ia_plano_ligado_em timestamptz;

create or replace function public.definir_ia_plano(p_espaco uuid, p_ligar boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin(p_espaco) then raise exception 'Só a administração pode alterar esta opção'; end if;
  update public.espacos
  set ia_plano = p_ligar,
      ia_plano_ligado_por = case when p_ligar then auth.uid() else ia_plano_ligado_por end,
      ia_plano_ligado_em = case when p_ligar then now() else ia_plano_ligado_em end
  where id = p_espaco;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (p_espaco, auth.uid(), case when p_ligar then 'ia_plano_ligada' else 'ia_plano_desligada' end, p_espaco::text, null);
end $$;
revoke execute on function public.definir_ia_plano(uuid, boolean) from public, anon;

-- 2) Passos do plano.
create table public.planos_passos (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  utente_id uuid not null references public.utentes(id) on delete cascade,
  consulta_id uuid references public.consultas(id) on delete set null,
  autor_id uuid not null references public.membros(id),
  tipo text not null check (tipo in ('medicacao', 'habito', 'analise', 'consulta', 'outro')),
  texto text not null check (length(btrim(texto)) between 1 and 300),
  -- Ex.: «1 vez por dia», «3 vezes por semana». Livre, opcional.
  frequencia text check (frequencia is null or length(frequencia) <= 80),
  -- Até quando (hábitos, medicação) ou quando fazer (análise, consulta).
  data_alvo date,
  estado text not null default 'ativo' check (estado in ('ativo', 'concluido', 'cancelado')),
  estado_em timestamptz,
  gerado_por_ia boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index on public.planos_passos (utente_id, estado);
alter table public.planos_passos enable row level security;

create policy planos_passos_ler on public.planos_passos for select to authenticated
  using (public.clinico_que_segue(espaco_id, utente_id));
create policy planos_passos_criar on public.planos_passos for insert to authenticated
  with check (public.clinico_que_segue(espaco_id, utente_id)
              and autor_id = (public.meu_membro(espaco_id)).id
              and estado = 'ativo');
create policy planos_passos_alterar on public.planos_passos for update to authenticated
  using (public.clinico_que_segue(espaco_id, utente_id))
  with check (public.clinico_que_segue(espaco_id, utente_id));
-- Sem DELETE: um passo deixa de valer com «cancelado»; o histórico mantém-se.

create or replace function public.tg_plano_passo_alterado()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.autor_id := old.autor_id;
  new.criado_em := old.criado_em;
  new.espaco_id := old.espaco_id;
  new.utente_id := old.utente_id;
  new.gerado_por_ia := old.gerado_por_ia;
  new.atualizado_em := now();
  if new.estado is distinct from old.estado then new.estado_em := now(); end if;
  return new;
end $$;
revoke execute on function public.tg_plano_passo_alterado() from public, anon, authenticated;
create trigger plano_passo_alterado before update on public.planos_passos
  for each row execute function public.tg_plano_passo_alterado();

create trigger plano_passo_auditar after insert or update on public.planos_passos
  for each row execute function public.tg_auditar_registo_clinico();

-- 3) O que o utente marca como feito (um registo por passo e por dia).
create table public.planos_registos (
  passo_id uuid not null references public.planos_passos(id) on delete cascade,
  dia date not null,
  feito boolean not null default true,
  registado_em timestamptz not null default now(),
  primary key (passo_id, dia)
);
alter table public.planos_registos enable row level security;
create policy planos_registos_ler on public.planos_registos for select to authenticated
  using (exists (select 1 from public.planos_passos p
                 where p.id = passo_id and public.clinico_que_segue(p.espaco_id, p.utente_id)));
revoke insert, update, delete on public.planos_registos from anon, authenticated;

-- 4) Para a app do utente: os passos em vigor (e os concluídos há menos de 30 dias).
create or replace function public.meu_plano_app()
returns table (
  id uuid, espaco_id uuid, espaco_nome text, profissional text, tipo text, texto text,
  frequencia text, data_alvo date, estado text, criado_em timestamptz,
  feito_hoje boolean, dias_feitos_7 int
) language sql stable security definer set search_path = public as $$
  select p.id, p.espaco_id, e.nome, coalesce(m.nome_exibicao, ''), p.tipo, p.texto,
         p.frequencia, p.data_alvo, p.estado, p.criado_em,
         coalesce((select r.feito from public.planos_registos r
                   where r.passo_id = p.id and r.dia = (now() at time zone 'Europe/Lisbon')::date), false),
         (select count(*)::int from public.planos_registos r
          where r.passo_id = p.id and r.feito
            and r.dia > (now() at time zone 'Europe/Lisbon')::date - 7)
  from public.planos_passos p
  join public.utente_contas uc on uc.utente_id = p.utente_id and uc.user_id = auth.uid()
  join public.espacos e on e.id = p.espaco_id
  left join public.membros m on m.id = p.autor_id
  where p.estado = 'ativo'
     or (p.estado = 'concluido' and p.estado_em > now() - interval '30 days')
  order by p.estado, p.data_alvo nulls last, p.criado_em
$$;
revoke execute on function public.meu_plano_app() from public, anon;
grant execute on function public.meu_plano_app() to authenticated;

create or replace function public.marcar_passo_plano(p_passo uuid, p_dia date, p_feito boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_hoje date := (now() at time zone 'Europe/Lisbon')::date;
begin
  if not exists (
    select 1 from public.planos_passos p
    join public.utente_contas uc on uc.utente_id = p.utente_id and uc.user_id = auth.uid()
    where p.id = p_passo and p.estado = 'ativo'
  ) then raise exception 'Sem acesso'; end if;
  if p_dia > v_hoje or p_dia < v_hoje - 7 then raise exception 'Data inválida'; end if;
  insert into public.planos_registos (passo_id, dia, feito) values (p_passo, p_dia, p_feito)
  on conflict (passo_id, dia) do update set feito = excluded.feito, registado_em = now();
end $$;
revoke execute on function public.marcar_passo_plano(uuid, date, boolean) from public, anon;
grant execute on function public.marcar_passo_plano(uuid, date, boolean) to authenticated;

-- 5) Rascunho do plano por IA, na mesma fila de «Validações».
alter table public.rascunhos_ia drop constraint if exists rascunhos_ia_tipo_check;
alter table public.rascunhos_ia add constraint rascunhos_ia_tipo_check
  check (tipo in ('diario_consulta', 'plano'));
-- O consentimento da gravação só se aplica ao rascunho feito a partir da conversa.
alter table public.rascunhos_ia alter column consentimento_texto drop not null;
alter table public.rascunhos_ia add constraint rascunhos_ia_consentimento_check
  check (tipo <> 'diario_consulta' or consentimento_texto is not null);

-- Aprovar: grava os passos que o profissional reviu (pode ter editado, retirado ou acrescentado).
create or replace function public.aprovar_rascunho_plano(p_rascunho uuid, p_passos jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare r public.rascunhos_ia; v_eu public.membros; p jsonb; n int := 0;
begin
  select * into r from public.rascunhos_ia where id = p_rascunho for update;
  if r.id is null or r.tipo <> 'plano' or not public.e_autor_rascunho(r.autor_id) then raise exception 'Sem acesso'; end if;
  if r.estado <> 'pendente' then raise exception 'Este rascunho já foi tratado'; end if;
  if not public.clinico_que_segue(r.espaco_id, r.utente_id) then raise exception 'Sem acesso'; end if;
  v_eu := public.meu_membro(r.espaco_id);
  if jsonb_typeof(p_passos) <> 'array' or jsonb_array_length(p_passos) > 20 then raise exception 'Dados inválidos'; end if;
  for p in select * from jsonb_array_elements(p_passos) loop
    insert into public.planos_passos (espaco_id, utente_id, consulta_id, autor_id, tipo, texto, frequencia, data_alvo, gerado_por_ia)
    values (r.espaco_id, r.utente_id, r.consulta_id, v_eu.id, p->>'tipo', btrim(p->>'texto'),
            nullif(btrim(coalesce(p->>'frequencia', '')), ''), nullif(p->>'data_alvo', '')::date, true);
    n := n + 1;
  end loop;
  update public.rascunhos_ia set estado = 'aprovado', decidido_em = now() where id = r.id;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (r.espaco_id, auth.uid(), 'rascunho_ia_aprovado', r.utente_id::text, jsonb_build_object('rascunho', r.id, 'tipo', 'plano', 'passos', n));
  return n;
end $$;
revoke execute on function public.aprovar_rascunho_plano(uuid, jsonb) from public, anon;
