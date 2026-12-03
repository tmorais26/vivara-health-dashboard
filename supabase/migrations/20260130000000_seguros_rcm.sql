-- Seguros, passo 2 (só clínicas): ciclo de receita com as entidades.
-- 1) Tabela de preços por entidade × serviço (valor acordado e copagamento), usada para
--    pré-preencher o regime da consulta.
-- 2) Recusas com motivo e histórico de estados junto da entidade (para corrigir e refaturar).
-- 3) Recebimentos das entidades: um pagamento por lote, repartido pelas consultas; pagamento
--    parcial fica como divergência.
-- 4) Painel do ciclo de receita por entidade.

-- 1) Preços acordados ------------------------------------------------------------------------
create table public.entidade_precos (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  entidade_id uuid not null references public.entidades(id) on delete cascade,
  servico_id uuid not null references public.servicos(id) on delete cascade,
  valor numeric(10, 2) check (valor is null or valor >= 0),
  copagamento numeric(10, 2) not null check (copagamento >= 0),
  atualizado_em timestamptz not null default now(),
  unique (entidade_id, servico_id),
  check (valor is null or copagamento <= valor)
);
alter table public.entidade_precos enable row level security;
create policy entidade_precos_ler on public.entidade_precos for select to authenticated
  using (public.e_membro(espaco_id));
create policy exige_2fa on public.entidade_precos as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Guardar (ou apagar, com copagamento nulo) o preço de um serviço numa entidade com acordo.
create or replace function public.definir_preco_entidade(p_entidade uuid, p_servico uuid,
  p_valor numeric, p_copagamento numeric)
returns void language plpgsql security definer set search_path = public as $$
declare en public.entidades;
begin
  select * into en from public.entidades where id = p_entidade;
  if not found or not public.e_admin(en.espaco_id) then raise exception 'Sem acesso'; end if;
  if en.tipo <> 'acordo' then raise exception 'Só entidades com acordo têm tabela de preços'; end if;
  if not exists (select 1 from public.servicos where id = p_servico and espaco_id = en.espaco_id) then
    raise exception 'Serviço inválido';
  end if;
  if p_copagamento is null then
    delete from public.entidade_precos where entidade_id = en.id and servico_id = p_servico;
    return;
  end if;
  if p_copagamento < 0 or (p_valor is not null and (p_valor < 0 or p_copagamento > p_valor)) then
    raise exception 'Indique um copagamento entre 0 e o valor';
  end if;
  insert into public.entidade_precos (espaco_id, entidade_id, servico_id, valor, copagamento)
  values (en.espaco_id, en.id, p_servico, round(p_valor, 2), round(p_copagamento, 2))
  on conflict (entidade_id, servico_id) do update
    set valor = excluded.valor, copagamento = excluded.copagamento, atualizado_em = now();
end $$;
revoke execute on function public.definir_preco_entidade(uuid, uuid, numeric, numeric) from public, anon;

-- 2) Recusas e histórico ---------------------------------------------------------------------
alter table public.consultas add column if not exists motivo_recusa text
  check (length(motivo_recusa) <= 300);

create table public.faturacao_entidade_eventos (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  consulta_id uuid not null references public.consultas(id) on delete cascade,
  entidade_id uuid references public.entidades(id) on delete set null,
  estado text not null,
  motivo text,
  valor numeric(10, 2),
  autor_id uuid references public.membros(id) on delete set null,
  criado_em timestamptz not null default clock_timestamp()
);
create index faturacao_entidade_eventos_consulta on public.faturacao_entidade_eventos (consulta_id, criado_em);
alter table public.faturacao_entidade_eventos enable row level security;
create policy faturacao_entidade_eventos_ler on public.faturacao_entidade_eventos for select to authenticated
  using (public.e_faturacao(espaco_id));
create policy exige_2fa on public.faturacao_entidade_eventos as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- O motivo da recusa também é protegido (só a faturação o altera).
create or replace function public.tg_consulta_regime_protegido()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.regime, new.entidade_id, new.copagamento, new.autorizacao, new.estado_entidade, new.motivo_recusa)
     is distinct from (old.regime, old.entidade_id, old.copagamento, old.autorizacao, old.estado_entidade, old.motivo_recusa)
     and auth.uid() is not null and not public.e_faturacao(new.espaco_id) then
    raise exception 'Só a faturação altera o regime da consulta';
  end if;
  -- Fora do estado "recusada" não há motivo de recusa.
  if new.estado_entidade is distinct from 'recusada' then new.motivo_recusa := null; end if;
  return new;
end $$;

-- Cada mudança de estado junto da entidade fica registada.
create or replace function public.tg_consulta_evento_entidade()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.estado_entidade is not null and (tg_op = 'INSERT' or new.estado_entidade is distinct from old.estado_entidade
     or new.motivo_recusa is distinct from old.motivo_recusa) then
    insert into public.faturacao_entidade_eventos (espaco_id, consulta_id, entidade_id, estado, motivo, valor, autor_id)
    values (new.espaco_id, new.id, new.entidade_id, new.estado_entidade, new.motivo_recusa,
            greatest(coalesce(new.valor, 0) - coalesce(new.copagamento, 0), 0),
            case when auth.uid() is not null then (public.meu_membro(new.espaco_id)).id end);
  end if;
  return new;
end $$;
revoke execute on function public.tg_consulta_evento_entidade() from public, anon, authenticated;
create trigger consultas_evento_entidade after insert or update of estado_entidade, motivo_recusa on public.consultas
  for each row execute function public.tg_consulta_evento_entidade();

-- Recusar com motivo (obrigatório).
create or replace function public.recusar_faturacao_entidade(p_consultas uuid[], p_motivo text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_motivo is null or length(trim(p_motivo)) = 0 then raise exception 'Indique o motivo da recusa'; end if;
  update public.consultas c set estado_entidade = 'recusada', estado_entidade_em = now(),
    motivo_recusa = left(trim(p_motivo), 300)
  where c.id = any(p_consultas) and c.regime = 'acordo' and c.estado_entidade in ('enviada', 'por_faturar', 'recusada')
    and public.e_faturacao(c.espaco_id);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.recusar_faturacao_entidade(uuid[], text) from public, anon;

-- Marcar estados: a recusa passa a exigir motivo (recusar_faturacao_entidade) e "paga" passa a
-- vir dos recebimentos; manter "paga" manual para quem não regista recebimentos.
create or replace function public.marcar_faturacao_entidade(p_consultas uuid[], p_estado text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_estado not in ('por_faturar', 'enviada', 'paga') then raise exception 'Estado inválido'; end if;
  update public.consultas c set estado_entidade = p_estado, estado_entidade_em = now()
  where c.id = any(p_consultas) and c.regime = 'acordo' and public.e_faturacao(c.espaco_id);
  get diagnostics n = row_count;
  return n;
end $$;

-- Definir o regime: sem copagamento indicado, usa a tabela de preços da entidade.
create or replace function public.definir_regime_consulta(p_consulta uuid, p_entidade uuid, p_valor numeric,
  p_copagamento numeric, p_autorizacao text)
returns void language plpgsql security definer set search_path = public as $$
declare c public.consultas; en public.entidades; pr public.entidade_precos; v_cop numeric; v_valor numeric;
begin
  select * into c from public.consultas where id = p_consulta for update;
  if not found or not public.e_faturacao(c.espaco_id) then raise exception 'Sem acesso'; end if;
  if (select tipo from public.espacos where id = c.espaco_id) <> 'clinica' then
    raise exception 'Seguros e acordos são do Plano Clínica';
  end if;
  if c.estado_entidade in ('enviada', 'paga') then
    raise exception 'Esta consulta já foi faturada à entidade';
  end if;
  if p_valor is not null and p_valor < 0 then raise exception 'Valor inválido'; end if;
  if p_entidade is null then
    update public.consultas set regime = 'particular', entidade_id = null, copagamento = null,
      autorizacao = null, estado_entidade = null, estado_entidade_em = null,
      valor = coalesce(p_valor, valor)
    where id = c.id;
    return;
  end if;
  select * into en from public.entidades where id = p_entidade and espaco_id = c.espaco_id and ativo;
  if not found then raise exception 'Entidade inválida'; end if;
  v_cop := p_copagamento;
  v_valor := p_valor;
  if en.tipo = 'acordo' and c.servico_id is not null then
    select * into pr from public.entidade_precos where entidade_id = en.id and servico_id = c.servico_id;
    if found then
      v_cop := coalesce(v_cop, pr.copagamento);
      v_valor := coalesce(v_valor, pr.valor);
    end if;
  end if;
  if en.tipo = 'acordo' and (v_cop is null or v_cop < 0
       or v_cop > coalesce(v_valor, c.valor, v_cop)) then
    raise exception 'Indique um copagamento entre 0 e o valor da consulta';
  end if;
  update public.consultas set
    regime = en.tipo, entidade_id = en.id,
    valor = coalesce(v_valor, valor),
    copagamento = case when en.tipo = 'acordo' then round(v_cop, 2) end,
    autorizacao = nullif(trim(p_autorizacao), ''),
    estado_entidade = case when en.tipo = 'acordo' then 'por_faturar' end,
    estado_entidade_em = case when en.tipo = 'acordo' then now() end
  where id = c.id;
end $$;

-- 3) Recebimentos das entidades --------------------------------------------------------------
create table public.recebimentos_entidade (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  entidade_id uuid not null references public.entidades(id) on delete restrict,
  data date not null,
  referencia text check (length(referencia) <= 80),
  valor_total numeric(10, 2) not null check (valor_total >= 0),
  criado_por uuid references public.membros(id) on delete set null,
  criado_em timestamptz not null default now()
);
create table public.recebimentos_entidade_linhas (
  id uuid primary key default gen_random_uuid(),
  recebimento_id uuid not null references public.recebimentos_entidade(id) on delete cascade,
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  consulta_id uuid not null references public.consultas(id) on delete restrict,
  valor numeric(10, 2) not null check (valor >= 0),
  unique (recebimento_id, consulta_id)
);
create index recebimentos_entidade_linhas_consulta on public.recebimentos_entidade_linhas (consulta_id);
alter table public.recebimentos_entidade enable row level security;
alter table public.recebimentos_entidade_linhas enable row level security;
create policy recebimentos_entidade_ler on public.recebimentos_entidade for select to authenticated
  using (public.e_faturacao(espaco_id));
create policy recebimentos_entidade_linhas_ler on public.recebimentos_entidade_linhas for select to authenticated
  using (public.e_faturacao(espaco_id));
create policy exige_2fa on public.recebimentos_entidade as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
create policy exige_2fa on public.recebimentos_entidade_linhas as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Registar um pagamento da entidade e reparti-lo pelas consultas:
-- p_linhas = [{"consulta_id": "...", "valor": 45.00}, ...]
-- Cada consulta totalmente recebida passa a "paga"; recebida em parte fica "enviada" (divergência).
create or replace function public.registar_recebimento_entidade(p_entidade uuid, p_data date,
  p_referencia text, p_valor_total numeric, p_linhas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare en public.entidades; v_id uuid; l jsonb; c public.consultas; v numeric; soma numeric := 0;
  n_pagas int := 0; n_parciais int := 0; v_parte numeric; v_recebido numeric;
begin
  select * into en from public.entidades where id = p_entidade;
  if not found or not public.e_faturacao(en.espaco_id) then raise exception 'Sem acesso'; end if;
  if en.tipo <> 'acordo' then raise exception 'Só entidades com acordo'; end if;
  if p_valor_total is null or p_valor_total < 0 then raise exception 'Valor inválido'; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'Data inválida'; end if;
  if jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'Indique pelo menos uma consulta';
  end if;
  insert into public.recebimentos_entidade (espaco_id, entidade_id, data, referencia, valor_total, criado_por)
  values (en.espaco_id, en.id, p_data, nullif(trim(p_referencia), ''), round(p_valor_total, 2),
          (public.meu_membro(en.espaco_id)).id)
  returning id into v_id;
  for l in select * from jsonb_array_elements(p_linhas) loop
    v := round((l->>'valor')::numeric, 2);
    if v is null or v < 0 then raise exception 'Valor inválido numa linha'; end if;
    select * into c from public.consultas where id = (l->>'consulta_id')::uuid for update;
    if not found or c.entidade_id is distinct from en.id or c.regime <> 'acordo' then
      raise exception 'Consulta não pertence a esta entidade';
    end if;
    if c.estado_entidade = 'paga' then raise exception 'Consulta já paga pela entidade'; end if;
    insert into public.recebimentos_entidade_linhas (recebimento_id, espaco_id, consulta_id, valor)
    values (v_id, en.espaco_id, c.id, v);
    soma := soma + v;
    v_parte := greatest(coalesce(c.valor, 0) - coalesce(c.copagamento, 0), 0);
    select coalesce(sum(x.valor), 0) into v_recebido from public.recebimentos_entidade_linhas x where x.consulta_id = c.id;
    if v_recebido >= v_parte then
      update public.consultas set estado_entidade = 'paga', estado_entidade_em = now() where id = c.id;
      n_pagas := n_pagas + 1;
    else
      update public.consultas set estado_entidade = 'enviada', estado_entidade_em = now()
      where id = c.id and estado_entidade <> 'enviada';
      n_parciais := n_parciais + 1;
    end if;
  end loop;
  if soma > p_valor_total + 0.005 then raise exception 'As linhas somam mais do que o valor recebido'; end if;
  return jsonb_build_object('recebimento_id', v_id, 'pagas', n_pagas, 'parciais', n_parciais,
    'nao_atribuido', round(p_valor_total - soma, 2));
end $$;
revoke execute on function public.registar_recebimento_entidade(uuid, date, text, numeric, jsonb) from public, anon;

-- 4) Painel do ciclo de receita ---------------------------------------------------------------
-- Por entidade, consultas realizadas no período: faturado (enviada/paga/recusada), recebido,
-- pendente, recusas, prazo médio de pagamento (do 1.º envio ao pagamento) e divergências.
-- O aging conta tudo o que está enviado e por receber, de qualquer data.
create or replace function public.painel_receita(p_espaco uuid, p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.e_faturacao(p_espaco) then raise exception 'Sem acesso à faturação'; end if;
  with base as (
    select c.id, c.entidade_id, c.estado_entidade, c.inicio,
           greatest(coalesce(c.valor, 0) - coalesce(c.copagamento, 0), 0) as parte,
           coalesce((select sum(x.valor) from public.recebimentos_entidade_linhas x where x.consulta_id = c.id), 0) as recebido,
           (select min(ev.criado_em) from public.faturacao_entidade_eventos ev
             where ev.consulta_id = c.id and ev.estado = 'enviada') as enviada_em,
           (select max(ev.criado_em) from public.faturacao_entidade_eventos ev
             where ev.consulta_id = c.id and ev.estado = 'paga') as paga_em
    from public.consultas c
    where c.espaco_id = p_espaco and c.regime = 'acordo' and c.estado = 'realizada'
  ), periodo as (
    select * from base where inicio::date between p_de and p_ate
  ), por_ent as (
    select e.id, e.nome,
      coalesce(sum(p.parte) filter (where p.estado_entidade = 'por_faturar'), 0) as por_faturar,
      coalesce(sum(p.parte) filter (where p.estado_entidade in ('enviada', 'paga', 'recusada')), 0) as faturado,
      coalesce(sum(case when p.estado_entidade = 'paga' then greatest(p.recebido, p.parte) else p.recebido end), 0) as recebido,
      coalesce(sum(greatest(p.parte - p.recebido, 0)) filter (where p.estado_entidade = 'enviada'), 0) as pendente,
      count(p.id) filter (where p.estado_entidade in ('enviada', 'paga', 'recusada')) as n_faturadas,
      count(p.id) filter (where p.estado_entidade = 'recusada') as n_recusadas,
      coalesce(sum(p.parte) filter (where p.estado_entidade = 'recusada'), 0) as recusado,
      round(avg(extract(epoch from (p.paga_em - p.enviada_em)) / 86400)
        filter (where p.paga_em is not null and p.enviada_em is not null and p.estado_entidade = 'paga'))::int as prazo_medio_dias,
      count(p.id) filter (where p.recebido > 0 and p.recebido < p.parte and p.estado_entidade = 'enviada') as n_divergencias
    from public.entidades e
    left join periodo p on p.entidade_id = e.id
    where e.espaco_id = p_espaco and e.tipo = 'acordo'
    group by e.id, e.nome
  ), aging as (
    select b.entidade_id,
      coalesce(sum(greatest(b.parte - b.recebido, 0)) filter (where now() - coalesce(b.enviada_em, b.inicio) <= interval '30 days'), 0) as a0_30,
      coalesce(sum(greatest(b.parte - b.recebido, 0)) filter (where now() - coalesce(b.enviada_em, b.inicio) > interval '30 days'
        and now() - coalesce(b.enviada_em, b.inicio) <= interval '60 days'), 0) as a31_60,
      coalesce(sum(greatest(b.parte - b.recebido, 0)) filter (where now() - coalesce(b.enviada_em, b.inicio) > interval '60 days'
        and now() - coalesce(b.enviada_em, b.inicio) <= interval '90 days'), 0) as a61_90,
      coalesce(sum(greatest(b.parte - b.recebido, 0)) filter (where now() - coalesce(b.enviada_em, b.inicio) > interval '90 days'), 0) as a90
    from base b where b.estado_entidade = 'enviada'
    group by b.entidade_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'entidade_id', pe.id, 'nome', pe.nome,
      'por_faturar', pe.por_faturar, 'faturado', pe.faturado, 'recebido', pe.recebido,
      'pendente', pe.pendente, 'recusado', pe.recusado,
      'n_faturadas', pe.n_faturadas, 'n_recusadas', pe.n_recusadas,
      'pct_recusas', case when pe.n_faturadas > 0 then round(100.0 * pe.n_recusadas / pe.n_faturadas, 1) end,
      'prazo_medio_dias', pe.prazo_medio_dias, 'n_divergencias', pe.n_divergencias,
      'aging', jsonb_build_object('a0_30', coalesce(a.a0_30, 0), 'a31_60', coalesce(a.a31_60, 0),
                                  'a61_90', coalesce(a.a61_90, 0), 'a90', coalesce(a.a90, 0))
    ) order by pe.nome), '[]'::jsonb)
  into r
  from por_ent pe left join aging a on a.entidade_id = pe.id
  where pe.n_faturadas > 0 or pe.por_faturar > 0 or a.entidade_id is not null;
  return r;
end $$;
revoke execute on function public.painel_receita(uuid, date, date) from public, anon;
