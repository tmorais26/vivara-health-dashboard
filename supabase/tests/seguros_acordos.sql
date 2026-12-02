-- Teste dos seguros e acordos (passo 1). Tudo é revertido no fim.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_med uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid();
  c uuid; m_med uuid; m_dona uuid; m_adm uuid; ind uuid; u_ind uuid := gen_random_uuid();
  e_medis uuid; e_reemb uuid; ut uuid; ut2 uuid; con uuid; con2 uuid; con3 uuid; j jsonb; n int; t text; out text := '';
begin
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;
  create function pg_temp.como(p uuid) returns void language plpgsql as $f$
  begin perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $f$;
  create function pg_temp.tentar(p uuid, q text) returns text language plpgsql as $f$
  begin perform pg_temp.como(p); begin execute q; exception when others then execute 'reset role'; return 'bloqueado'; end; execute 'reset role'; return 'ok'; end $f$;
  create function pg_temp.srv() returns void language plpgsql as $f$
  begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role'; end $f$;

  insert into auth.users (id, email, aud, role) values
    (u_dona, 'teste-seg-dona@vivara.invalid', 'authenticated', 'authenticated'),
    (u_med, 'teste-seg-med@vivara.invalid', 'authenticated', 'authenticated'),
    (u_adm, 'teste-seg-adm@vivara.invalid', 'authenticated', 'authenticated'),
    (u_ind, 'teste-seg-ind@vivara.invalid', 'authenticated', 'authenticated');
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-seg', 'Dona', 'administrativo');
  m_med := public.convidar_membro(c, 'teste-seg-med@vivara.invalid', 'Dr. Seg', 'medico');
  m_adm := public.convidar_membro(c, 'teste-seg-adm@vivara.invalid', 'Rececao', 'administrativo');
  perform public.definir_pagamentos_online(c, true, 'teste', '2b0f63e2-9fb5-4e52-aca0-b4bf0339bbe6',
    'eae4aa59-8e5b-4ec2-887d-b02768481a92', '{mbw,mb,cc}', 30);
  reset role;
  perform pg_temp.como(u_ind); ind := public.criar_espaco('individual', 'teste-seg-ind', 'Dra. Ind', 'medico'); reset role;
  select id into m_dona from public.membros where espaco_id = c and papel_admin is not null;

  -- Entidades: só a administração da clínica cria; individual não tem.
  out := out || pg_temp.chk('administrativa não cria entidades', 'bloqueado', pg_temp.tentar(u_adm,
    format('insert into public.entidades (espaco_id, nome, tipo) values (%L, %L, %L)', c, 'X', 'acordo')));
  out := out || pg_temp.chk('médico individual não cria entidades', 'bloqueado', pg_temp.tentar(u_ind,
    format('insert into public.entidades (espaco_id, nome, tipo) values (%L, %L, %L)', ind, 'X', 'acordo')));
  perform pg_temp.como(u_dona);
  insert into public.entidades (espaco_id, nome, tipo) values (c, 'Médis', 'acordo') returning id into e_medis;
  insert into public.entidades (espaco_id, nome, tipo) values (c, 'Seguro Reembolso', 'reembolso') returning id into e_reemb;
  reset role;
  perform pg_temp.como(u_med); select count(*) into n from public.entidades where espaco_id = c; reset role;
  out := out || pg_temp.chk('equipa vê as entidades', '2', n::text);

  insert into public.utentes (espaco_id, nome, email, subsistema, numero_beneficiario, criado_por)
    values (c, 'Rita Seguro', 'rita@vivara.invalid', 'Médis', '123', m_med) returning id into ut;
  insert into public.utentes (espaco_id, nome, email, criado_por) values (c, 'Paulo Particular', 'paulo@vivara.invalid', m_med) returning id into ut2;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado)
    values (c, ut, m_med, now() - interval '5 hours', 30, m_med, 60, 'realizada') returning id into con;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado)
    values (c, ut2, m_med, now() - interval '5 hours', 30, m_med, 50, 'realizada') returning id into con2;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado)
    values (c, ut, m_med, now() - interval '6 hours', 30, m_med, 40, 'realizada') returning id into con3;

  -- Correção rápida: utente com seguro na ficha e regime por definir não é cobrado automaticamente.
  perform pg_temp.srv(); select string_agg(d.valor::text, ',' order by d.valor) into t from public.cobrancas_devidas() d where d.espaco_id = c; reset role;
  out := out || pg_temp.chk('cobrança automática: só o particular (seguro por definir fica de fora)', '50.00', t);

  -- Regime: o médico não define; a receção define.
  out := out || pg_temp.chk('médico não define o regime', 'bloqueado', pg_temp.tentar(u_med,
    format('select public.definir_regime_consulta(%L, %L, 60, 15, null)', con, e_medis)));
  out := out || pg_temp.chk('médico também não altera direto na tabela', 'bloqueado', pg_temp.tentar(u_med,
    format('update public.consultas set copagamento = 0 where id = %L', con)));
  out := out || pg_temp.chk('copagamento acima do valor recusado', 'bloqueado', pg_temp.tentar(u_adm,
    format('select public.definir_regime_consulta(%L, %L, 60, 70, null)', con, e_medis)));
  out := out || pg_temp.chk('receção define acordo com copagamento', 'ok', pg_temp.tentar(u_adm,
    format('select public.definir_regime_consulta(%L, %L, 60, 15, %L)', con, e_medis, 'AUT-1')));
  select regime || '/' || valor_utente || '/' || estado_entidade || '/' || autorizacao into t from public.consultas where id = con;
  out := out || pg_temp.chk('acordo: utente paga 15, fica por faturar', 'acordo/15.00/por_faturar/AUT-1', t);
  out := out || pg_temp.chk('receção define reembolso', 'ok', pg_temp.tentar(u_adm,
    format('select public.definir_regime_consulta(%L, %L, null, null, null)', con3, e_reemb)));
  select regime || '/' || valor_utente || '/' || coalesce(estado_entidade, '-') into t from public.consultas where id = con3;
  out := out || pg_temp.chk('reembolso: utente paga tudo, nada a faturar', 'reembolso/40.00/-', t);

  -- Cobrança automática passa a cobrar só a parte do utente.
  perform pg_temp.srv(); select string_agg(d.valor::text, ',' order by d.valor) into t from public.cobrancas_devidas() d where d.espaco_id = c; reset role;
  out := out || pg_temp.chk('cobrança automática: copagamento 15, reembolso 40, particular 50', '15.00,40.00,50.00', t);

  -- Conta corrente e indicadores.
  perform pg_temp.como(u_adm); j := public.conta_corrente(ut); reset role;
  out := out || pg_temp.chk('conta corrente da utente: 15 + 40', '55.00', j->>'debito');
  perform pg_temp.como(u_adm);
  j := public.resumo_faturacao(c, current_date - 1, current_date + 1);
  reset role;
  out := out || pg_temp.chk('por receber dos utentes: 15 + 50 + 40', '105.00', j->>'por_receber');
  out := out || pg_temp.chk('a faturar às entidades: 60 - 15', '45.00', j->>'a_faturar_entidades');

  -- Estados junto da entidade.
  perform pg_temp.como(u_adm); n := public.marcar_faturacao_entidade(array[con, con2], 'enviada'); reset role;
  out := out || pg_temp.chk('só as consultas com acordo mudam de estado', '1', n::text);
  out := out || pg_temp.chk('depois de enviada não se muda o regime', 'bloqueado', pg_temp.tentar(u_adm,
    format('select public.definir_regime_consulta(%L, null, null, null, null)', con)));
  perform pg_temp.como(u_adm); n := public.marcar_faturacao_entidade(array[con], 'paga'); reset role;
  select estado_entidade into t from public.consultas where id = con;
  out := out || pg_temp.chk('marcada como paga', 'paga', t);
  perform pg_temp.como(u_med); n := public.marcar_faturacao_entidade(array[con], 'por_faturar'); reset role;
  out := out || pg_temp.chk('médico não marca faturação', '0', n::text);
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
