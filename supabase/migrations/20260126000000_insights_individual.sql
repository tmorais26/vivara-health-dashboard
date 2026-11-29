-- Médico individual: sem gestão administrativa (cobranças, caixa, despesas, comissões, pagamentos
-- online). Fica só com os insights financeiros, calculados a partir das consultas e dos preços.
-- Os pagamentos online passam a ser só para clínicas.

create or replace function public.definir_pagamentos_online(
  p_espaco uuid, p_ativo boolean, p_ambiente text, p_account_id text, p_api_key text,
  p_metodos text[], p_validade_dias int)
returns void language plpgsql security definer set search_path = public as $$
declare v_cfg public.pagamentos_config; v_key uuid;
begin
  if not public.e_admin(p_espaco) then raise exception 'Só a administração configura os pagamentos'; end if;
  if (select tipo from public.espacos where id = p_espaco) <> 'clinica' then
    raise exception 'Os pagamentos online são do Plano Clínica';
  end if;
  select * into v_cfg from public.pagamentos_config where espaco_id = p_espaco;
  v_key := v_cfg.api_key_id;
  if nullif(trim(p_api_key), '') is not null then
    if trim(p_api_key) !~ '^[0-9a-fA-F-]{36}$' then raise exception 'Chave da API inválida'; end if;
    if v_key is null then
      v_key := vault.create_secret(trim(p_api_key), 'easypay_' || p_espaco::text, 'Chave Easypay do espaço');
    else
      perform vault.update_secret(v_key, trim(p_api_key));
    end if;
  end if;
  if p_ativo and (nullif(trim(p_account_id), '') is null or v_key is null) then
    raise exception 'Indique o Account ID e a chave da API antes de ligar';
  end if;
  insert into public.pagamentos_config (espaco_id, ativo, ambiente, account_id, api_key_id, metodos, validade_dias, atualizado_em)
  values (p_espaco, p_ativo, p_ambiente, nullif(trim(p_account_id), ''), v_key, p_metodos, p_validade_dias, now())
  on conflict (espaco_id) do update set ativo = excluded.ativo, ambiente = excluded.ambiente,
    account_id = excluded.account_id, api_key_id = excluded.api_key_id, metodos = excluded.metodos,
    validade_dias = excluded.validade_dias, atualizado_em = now();
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (p_espaco, auth.uid(), 'pagamentos_config', p_espaco::text,
          jsonb_build_object('ativo', p_ativo, 'ambiente', p_ambiente, 'chave_alterada', nullif(trim(p_api_key), '') is not null));
end $$;
revoke execute on function public.definir_pagamentos_online(uuid, boolean, text, text, text, text[], int) from public, anon;

create or replace function public.criar_pedido_pagamento(p_utente uuid, p_consulta uuid, p_valor numeric, p_descricao text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.utentes; cfg public.pagamentos_config; v_id uuid; v_token uuid;
begin
  select * into u from public.utentes where id = p_utente;
  if not found or not public.e_faturacao(u.espaco_id) then raise exception 'Sem acesso à faturação'; end if;
  select c.* into cfg from public.pagamentos_config c join public.espacos e on e.id = c.espaco_id
  where c.espaco_id = u.espaco_id and c.ativo and e.tipo = 'clinica';
  if not found then raise exception 'Os pagamentos online não estão configurados'; end if;
  if p_consulta is not null and not exists (select 1 from public.consultas where id = p_consulta and utente_id = p_utente) then
    raise exception 'Consulta inválida';
  end if;
  insert into public.pedidos_pagamento (espaco_id, utente_id, consulta_id, valor, descricao, criado_por, expira_em)
  values (u.espaco_id, p_utente, p_consulta, round(p_valor, 2), trim(p_descricao),
          (public.meu_membro(u.espaco_id)).id, now() + make_interval(days => cfg.validade_dias))
  returning id, token into v_id, v_token;
  return jsonb_build_object('id', v_id, 'token', v_token);
end $$;
revoke execute on function public.criar_pedido_pagamento(uuid, uuid, numeric, text) from public, anon;

-- Insights financeiros a partir das consultas (período pedido e período anterior com a mesma duração).
create or replace function public.insights_financeiros(p_espaco uuid, p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_dias int := p_ate - p_de + 1; v_r jsonb;
begin
  if not public.e_faturacao(p_espaco) then raise exception 'Sem acesso'; end if;
  if v_dias < 1 or v_dias > 3700 then raise exception 'Período inválido'; end if;
  with c as (
    select c.*, (c.inicio at time zone 'Europe/Lisbon')::date as dia
    from public.consultas c
    where c.espaco_id = p_espaco
      and (c.inicio at time zone 'Europe/Lisbon')::date between p_de - v_dias and p_ate
  ), atual as (select * from c where dia >= p_de), antes as (select * from c where dia < p_de),
  primeira as (
    select utente_id, min((inicio at time zone 'Europe/Lisbon')::date) d from public.consultas
    where espaco_id = p_espaco and estado = 'realizada' group by utente_id
  ),
  resumo as (
    select x.periodo,
      coalesce(sum(x.valor) filter (where x.estado = 'realizada'), 0) as faturado,
      count(*) filter (where x.estado = 'realizada') as realizadas,
      count(*) filter (where x.estado = 'falta') as faltas,
      count(*) filter (where x.estado = 'cancelada') as canceladas,
      coalesce(sum(x.duracao_min) filter (where x.estado = 'realizada'), 0) as minutos,
      coalesce(sum(x.valor) filter (where x.estado = 'falta'), 0) as perdido_faltas,
      count(distinct x.utente_id) filter (where x.estado = 'realizada') as utentes,
      count(*) filter (where x.estado = 'realizada' and x.valor is null) as sem_valor
    from (select 'atual' periodo, * from atual union all select 'antes', * from antes) x
    group by x.periodo
  )
  select jsonb_build_object(
    'atual', coalesce((select to_jsonb(rs) - 'periodo' from resumo rs where rs.periodo = 'atual'), '{}'::jsonb),
    'antes', coalesce((select to_jsonb(rs) - 'periodo' from resumo rs where rs.periodo = 'antes'), '{}'::jsonb),
    'novos_utentes', (select count(*) from primeira where d between p_de and p_ate),
    'agendado_futuro', coalesce((select sum(valor) from public.consultas where espaco_id = p_espaco
                          and estado = 'agendada' and inicio > now()), 0),
    'por_mes', coalesce((select jsonb_agg(jsonb_build_object('mes', mes, 'valor', v, 'consultas', n) order by mes)
       from (select to_char(dia, 'YYYY-MM') mes, coalesce(sum(valor), 0) v, count(*) n
             from atual where estado = 'realizada' group by 1) x), '[]'::jsonb),
    'por_servico', coalesce((select jsonb_agg(jsonb_build_object('nome', coalesce(s.nome, '—'), 'consultas', x.n, 'valor', x.v) order by x.v desc nulls last)
       from (select servico_id, count(*) n, sum(valor) v from atual where estado = 'realizada' group by servico_id) x
       left join public.servicos s on s.id = x.servico_id), '[]'::jsonb),
    'por_tipo', coalesce((select jsonb_object_agg(tipo, jsonb_build_object('consultas', n, 'valor', v))
       from (select tipo, count(*) n, coalesce(sum(valor), 0) v from atual where estado = 'realizada' group by tipo) x), '{}'::jsonb),
    'por_dia_semana', coalesce((select jsonb_agg(jsonb_build_object('dia', d, 'consultas', n, 'valor', v) order by d)
       from (select extract(isodow from dia)::int d, count(*) n, coalesce(sum(valor), 0) v
             from atual where estado = 'realizada' group by 1) x), '[]'::jsonb)
  ) into v_r;
  return v_r;
end $$;
revoke execute on function public.insights_financeiros(uuid, date, date) from public, anon;
