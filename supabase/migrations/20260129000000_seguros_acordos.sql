-- Seguros e subsistemas, passo 1 (só clínicas):
-- 1) Entidades de cada clínica (seguros e subsistemas), com acordo direto ou só reembolso.
-- 2) Regime de cada consulta: particular, acordo (o utente paga o copagamento; o resto fica
--    "a faturar" à entidade) ou reembolso (o utente paga tudo e pede o reembolso).
-- 3) Tudo o que se cobra ao utente passa a usar só a parte dele (valor_utente).
-- 4) A cobrança automática não cobra consultas de utentes com seguro na ficha cujo regime
--    ainda não foi definido (evita cobrar o valor total a quem só paga o copagamento).

create table public.entidades (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 80),
  tipo text not null check (tipo in ('acordo', 'reembolso')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (espaco_id, nome)
);
alter table public.entidades enable row level security;
create policy entidades_ler on public.entidades for select to authenticated using (public.e_membro(espaco_id));
create policy entidades_criar on public.entidades for insert to authenticated
  with check (public.e_admin(espaco_id)
              and (select tipo from public.espacos where id = espaco_id) = 'clinica');
create policy entidades_alterar on public.entidades for update to authenticated
  using (public.e_admin(espaco_id)) with check (public.e_admin(espaco_id));
create trigger entidades_espaco_imutavel before update on public.entidades
  for each row execute function public.tg_espaco_imutavel();
-- 2FA (a política restritiva tem de existir em todas as tabelas novas)
create policy exige_2fa on public.entidades as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

alter table public.consultas
  add column if not exists regime text not null default 'particular'
    check (regime in ('particular', 'acordo', 'reembolso')),
  add column if not exists entidade_id uuid references public.entidades(id) on delete restrict,
  add column if not exists copagamento numeric(10, 2) check (copagamento is null or copagamento >= 0),
  add column if not exists autorizacao text check (length(autorizacao) <= 60),
  add column if not exists estado_entidade text
    check (estado_entidade in ('por_faturar', 'enviada', 'paga', 'recusada')),
  add column if not exists estado_entidade_em timestamptz;
alter table public.consultas add constraint consultas_regime_coerente check (
  (regime = 'particular' and entidade_id is null and estado_entidade is null)
  or (regime = 'reembolso' and entidade_id is not null and estado_entidade is null)
  or (regime = 'acordo' and entidade_id is not null and estado_entidade is not null
      and (copagamento is null or valor is null or copagamento <= valor)));
-- O que cabe ao utente pagar.
alter table public.consultas add column if not exists valor_utente numeric(10, 2)
  generated always as (case when regime = 'acordo' then coalesce(copagamento, 0) else valor end) stored;
create index if not exists consultas_entidade on public.consultas (espaco_id, entidade_id, estado_entidade)
  where regime = 'acordo';

-- Só a faturação (administração e administrativos) muda o regime e o estado junto da entidade.
create or replace function public.tg_consulta_regime_protegido()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.regime, new.entidade_id, new.copagamento, new.autorizacao, new.estado_entidade)
     is distinct from (old.regime, old.entidade_id, old.copagamento, old.autorizacao, old.estado_entidade)
     and auth.uid() is not null and not public.e_faturacao(new.espaco_id) then
    raise exception 'Só a faturação altera o regime da consulta';
  end if;
  return new;
end $$;
revoke execute on function public.tg_consulta_regime_protegido() from public, anon, authenticated;
create trigger consultas_regime_protegido before update on public.consultas
  for each row execute function public.tg_consulta_regime_protegido();

-- Definir o regime de uma consulta (a entidade escolhida decide se é acordo ou reembolso).
create or replace function public.definir_regime_consulta(p_consulta uuid, p_entidade uuid, p_valor numeric,
  p_copagamento numeric, p_autorizacao text)
returns void language plpgsql security definer set search_path = public as $$
declare c public.consultas; en public.entidades;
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
  if en.tipo = 'acordo' and (p_copagamento is null or p_copagamento < 0
       or p_copagamento > coalesce(p_valor, c.valor, p_copagamento)) then
    raise exception 'Indique um copagamento entre 0 e o valor da consulta';
  end if;
  update public.consultas set
    regime = en.tipo, entidade_id = en.id,
    valor = coalesce(p_valor, valor),
    copagamento = case when en.tipo = 'acordo' then round(p_copagamento, 2) end,
    autorizacao = nullif(trim(p_autorizacao), ''),
    estado_entidade = case when en.tipo = 'acordo' then 'por_faturar' end,
    estado_entidade_em = case when en.tipo = 'acordo' then now() end
  where id = c.id;
end $$;
revoke execute on function public.definir_regime_consulta(uuid, uuid, numeric, numeric, text) from public, anon;

-- Marcar consultas como enviadas, pagas ou recusadas pela entidade (ou voltar a "por faturar").
create or replace function public.marcar_faturacao_entidade(p_consultas uuid[], p_estado text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_estado not in ('por_faturar', 'enviada', 'paga', 'recusada') then raise exception 'Estado inválido'; end if;
  update public.consultas c set estado_entidade = p_estado, estado_entidade_em = now()
  where c.id = any(p_consultas) and c.regime = 'acordo' and public.e_faturacao(c.espaco_id);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.marcar_faturacao_entidade(uuid[], text) from public, anon;

-- Conta corrente do utente: só a parte dele.
create or replace function public.conta_corrente(p_utente uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_espaco uuid; r jsonb;
begin
  select espaco_id into v_espaco from public.utentes where id = p_utente;
  if v_espaco is null or not public.e_faturacao(v_espaco) then raise exception 'Sem acesso à faturação'; end if;
  with mov as (
    select c.inicio::date as data, 'consulta' as tipo, c.id as ref,
           coalesce(s.nome, 'Consulta')
             || case when c.regime = 'acordo' then ' · ' || coalesce(en.nome, '') || ' (copagamento)' else '' end
             as descricao,
           c.valor_utente as debito, null::numeric as credito
    from public.consultas c
    left join public.servicos s on s.id = c.servico_id
    left join public.entidades en on en.id = c.entidade_id
    where c.utente_id = p_utente and c.estado = 'realizada' and c.valor_utente is not null and c.valor_utente > 0
    union all
    select i.data, 'item', i.id, i.descricao, i.valor, null
    from public.itens_cobranca i where i.utente_id = p_utente and i.estado = 'valido'
    union all
    select p.recebido_em, 'pagamento', p.id,
           p.metodo || coalesce(' · ' || p.fatura_ref, ''), null, p.valor
    from public.pagamentos p where p.utente_id = p_utente and p.estado = 'valido'
  )
  select jsonb_build_object(
    'movimentos', coalesce((select jsonb_agg(to_jsonb(m) order by m.data, m.tipo) from mov m), '[]'::jsonb),
    'debito', coalesce((select sum(debito) from mov), 0),
    'credito', coalesce((select sum(credito) from mov), 0)
  ) into r;
  return r;
end $$;
revoke execute on function public.conta_corrente(uuid) from public, anon;

-- Indicadores: "por receber" dos utentes passa a contar só a parte deles.
create or replace function public.resumo_faturacao(p_espaco uuid, p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.e_faturacao(p_espaco) then raise exception 'Sem acesso à faturação'; end if;
  with c as (
    select c.*, (c.inicio at time zone 'Europe/Lisbon')::date as dia from public.consultas c
    where c.espaco_id = p_espaco and (c.inicio at time zone 'Europe/Lisbon')::date between p_de and p_ate
  ), p as (
    select * from public.pagamentos where espaco_id = p_espaco and estado = 'valido' and recebido_em between p_de and p_ate
  ), pagas as (
    select consulta_id, sum(valor) total from public.pagamentos
    where espaco_id = p_espaco and estado = 'valido' and consulta_id is not null group by consulta_id
  )
  select jsonb_build_object(
    'recebido', coalesce((select sum(valor) from p), 0),
    'pagamentos', (select count(*) from p),
    'realizadas', (select count(*) from c where estado = 'realizada'),
    'faltas', (select count(*) from c where estado = 'falta'),
    'canceladas', (select count(*) from c where estado = 'cancelada'),
    'por_receber', coalesce((select sum(greatest(c.valor_utente - coalesce(pg.total, 0), 0)) from c
                             left join pagas pg on pg.consulta_id = c.id
                             where c.estado = 'realizada' and c.valor_utente is not null), 0),
    'a_faturar_entidades', coalesce((select sum(c.valor - coalesce(c.copagamento, 0)) from c
                             where c.estado = 'realizada' and c.regime = 'acordo'
                               and c.estado_entidade in ('por_faturar', 'enviada')), 0),
    'por_metodo', coalesce((select jsonb_object_agg(metodo, total) from (select metodo, sum(valor) total from p group by metodo) x), '{}'::jsonb),
    'por_profissional', coalesce((select jsonb_agg(jsonb_build_object('nome', m.nome_exibicao, 'consultas', x.n, 'valor', x.v) order by x.v desc nulls last)
       from (select profissional_id, count(*) n, sum(valor) v from c where estado = 'realizada' group by profissional_id) x
       join public.membros m on m.id = x.profissional_id), '[]'::jsonb),
    'por_servico', coalesce((select jsonb_agg(jsonb_build_object('nome', coalesce(s.nome, '—'), 'consultas', x.n, 'valor', x.v) order by x.v desc nulls last)
       from (select servico_id, count(*) n, sum(valor) v from c where estado = 'realizada' group by servico_id) x
       left join public.servicos s on s.id = x.servico_id), '[]'::jsonb),
    'por_mes', coalesce((select jsonb_agg(jsonb_build_object('mes', mes, 'valor', v) order by mes)
       from (select to_char(recebido_em, 'YYYY-MM') mes, sum(valor) v from p group by 1) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke execute on function public.resumo_faturacao(uuid, date, date) from public, anon;

-- Cobrança automática: só a parte do utente, e nunca a quem tem seguro na ficha sem regime definido.
create or replace function public.cobrancas_devidas()
returns table (consulta_id uuid, espaco_id uuid, utente_id uuid, valor numeric, inicio timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.espaco_id, c.utente_id,
         c.valor_utente - coalesce((select sum(p.valor) from public.pagamentos p
                                    where p.consulta_id = c.id and p.estado = 'valido'), 0),
         c.inicio
  from public.consultas c
  join public.utentes u on u.id = c.utente_id
  join public.espacos e on e.id = c.espaco_id and e.tipo = 'clinica'
  join public.pagamentos_config cfg on cfg.espaco_id = c.espaco_id and cfg.ativo and cfg.cobranca_auto
  where c.estado = 'realizada' and c.valor_utente > 0
    and not (c.regime = 'particular' and nullif(trim(coalesce(u.subsistema, '')), '') is not null)
    and c.inicio > now() - interval '14 days'
    and c.inicio + make_interval(mins => c.duracao_min) + make_interval(hours => cfg.espera_horas) <= now()
    and c.valor_utente > coalesce((select sum(p.valor) from public.pagamentos p
                                   where p.consulta_id = c.id and p.estado = 'valido'), 0)
    and not exists (select 1 from public.pedidos_pagamento pp where pp.consulta_id = c.id)
    and not exists (select 1 from public.pedidos_pagamento pp where pp.utente_id = c.utente_id
                    and pp.estado = 'pendente' and pp.criado_em >= c.inicio)
  limit 200
$$;
revoke execute on function public.cobrancas_devidas() from public, anon, authenticated;
grant execute on function public.cobrancas_devidas() to service_role;
