-- Teste do ciclo de receita com as entidades (seguros, passo 2). Tudo é revertido no fim.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_med uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid();
  c uuid; m_med uuid; e_medis uuid; e_reemb uuid; sv uuid; ut uuid;
  con1 uuid; con2 uuid; con3 uuid; j jsonb; n int; t text; out text := '';
begin
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;
  create function pg_temp.como(p uuid) returns void language plpgsql as $f$
  begin perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal1')::text, true); execute 'set local role authenticated'; end $f$;
  create function pg_temp.tentar(p uuid, q text) returns text language plpgsql as $f$
  begin perform pg_temp.como(p); begin execute q; exception when others then execute 'reset role'; return 'bloqueado'; end; execute 'reset role'; return 'ok'; end $f$;

  insert into auth.users (id, email, aud, role) values
    (u_dona, 'teste-rcm-dona@vivara.invalid', 'authenticated', 'authenticated'),
    (u_med, 'teste-rcm-med@vivara.invalid', 'authenticated', 'authenticated'),
    (u_adm, 'teste-rcm-adm@vivara.invalid', 'authenticated', 'authenticated');
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-rcm', 'Dona', 'administrativo');
  m_med := public.convidar_membro(c, 'teste-rcm-med@vivara.invalid', 'Dr. Rcm', 'medico');
  perform public.convidar_membro(c, 'teste-rcm-adm@vivara.invalid', 'Rececao', 'administrativo');
  insert into public.entidades (espaco_id, nome, tipo) values (c, 'Médis', 'acordo') returning id into e_medis;
  insert into public.entidades (espaco_id, nome, tipo) values (c, 'Reemb', 'reembolso') returning id into e_reemb;
  insert into public.servicos (espaco_id, nome, preco, iva_isencao) values (c, 'Consulta geral', 60, 'Art. 9.º CIVA') returning id into sv;
  reset role;

  -- 1) Tabela de preços
  out := out || pg_temp.chk('administrativa não define preços', 'bloqueado', pg_temp.tentar(u_adm,
    format('select public.definir_preco_entidade(%L, %L, 50, 15)', e_medis, sv)));
  out := out || pg_temp.chk('entidade de reembolso não tem tabela', 'bloqueado', pg_temp.tentar(u_dona,
    format('select public.definir_preco_entidade(%L, %L, 50, 15)', e_reemb, sv)));
  out := out || pg_temp.chk('copagamento acima do valor recusado', 'bloqueado', pg_temp.tentar(u_dona,
    format('select public.definir_preco_entidade(%L, %L, 50, 55)', e_medis, sv)));
  out := out || pg_temp.chk('administração define preço', 'ok', pg_temp.tentar(u_dona,
    format('select public.definir_preco_entidade(%L, %L, 50, 15)', e_medis, sv)));
  out := out || pg_temp.chk('atualiza o mesmo preço', 'ok', pg_temp.tentar(u_dona,
    format('select public.definir_preco_entidade(%L, %L, 50, 12.5)', e_medis, sv)));
  perform pg_temp.como(u_med); select count(*) into n from public.entidade_precos where espaco_id = c; reset role;
  out := out || pg_temp.chk('equipa vê os preços', '1', n::text);
  out := out || pg_temp.chk('escrita direta na tabela bloqueada', 'bloqueado', pg_temp.tentar(u_dona,
    format('insert into public.entidade_precos (espaco_id, entidade_id, servico_id, copagamento) values (%L, %L, %L, 1)', c, e_medis, sv)));

  insert into public.utentes (espaco_id, nome, email, subsistema, criado_por)
    values (c, 'Rita Seguro', 'rita-rcm@vivara.invalid', 'Médis', m_med) returning id into ut;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado, servico_id)
    values (c, ut, m_med, now() - interval '5 hours', 30, m_med, 60, 'realizada', sv) returning id into con1;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado, servico_id)
    values (c, ut, m_med, now() - interval '6 hours', 30, m_med, 60, 'realizada', sv) returning id into con2;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado, servico_id)
    values (c, ut, m_med, now() - interval '7 hours', 30, m_med, 60, 'realizada', sv) returning id into con3;

  -- Sem valor nem copagamento: usa a tabela (50 / 12,50).
  out := out || pg_temp.chk('regime pela tabela de preços', 'ok', pg_temp.tentar(u_adm,
    format('select public.definir_regime_consulta(%L, %L, null, null, null)', con1, e_medis)));
  select valor || '/' || copagamento || '/' || valor_utente into t from public.consultas where id = con1;
  out := out || pg_temp.chk('valor e copagamento da tabela', '50.00/12.50/12.50', t);
  perform pg_temp.tentar(u_adm, format('select public.definir_regime_consulta(%L, %L, 60, 10, null)', con2, e_medis));
  select valor || '/' || copagamento into t from public.consultas where id = con2;
  out := out || pg_temp.chk('valores indicados têm prioridade', '60.00/10.00', t);
  perform pg_temp.tentar(u_adm, format('select public.definir_regime_consulta(%L, %L, null, null, null)', con3, e_medis));

  -- 2) Recusas
  perform pg_temp.como(u_adm); n := public.marcar_faturacao_entidade(array[con1, con2, con3], 'enviada'); reset role;
  out := out || pg_temp.chk('enviadas 3', '3', n::text);
  out := out || pg_temp.chk('recusada sem motivo pelo marcar já não', 'bloqueado', pg_temp.tentar(u_adm,
    format('select public.marcar_faturacao_entidade(array[%L]::uuid[], %L)', con3, 'recusada')));
  out := out || pg_temp.chk('recusa sem motivo bloqueada', 'bloqueado', pg_temp.tentar(u_adm,
    format('select public.recusar_faturacao_entidade(array[%L]::uuid[], %L)', con3, '  ')));
  perform pg_temp.como(u_med); n := public.recusar_faturacao_entidade(array[con3], 'x'); reset role;
  out := out || pg_temp.chk('médico não recusa', '0', n::text);
  perform pg_temp.como(u_adm); n := public.recusar_faturacao_entidade(array[con3], 'Falta autorização'); reset role;
  select estado_entidade || '/' || motivo_recusa into t from public.consultas where id = con3;
  out := out || pg_temp.chk('recusada com motivo', 'recusada/Falta autorização', t);
  out := out || pg_temp.chk('corrigir e refaturar (regime de novo)', 'ok', pg_temp.tentar(u_adm,
    format('select public.definir_regime_consulta(%L, %L, null, null, %L)', con3, e_medis, 'AUT-9')));
  select estado_entidade || '/' || coalesce(motivo_recusa, '-') || '/' || autorizacao into t from public.consultas where id = con3;
  out := out || pg_temp.chk('volta a por faturar e limpa o motivo', 'por_faturar/-/AUT-9', t);
  select string_agg(estado, ',' order by criado_em) into t from public.faturacao_entidade_eventos where consulta_id = con3;
  out := out || pg_temp.chk('histórico de estados', 'por_faturar,enviada,recusada,por_faturar', t);
  perform pg_temp.como(u_med); select count(*) into n from public.faturacao_entidade_eventos where consulta_id = con3; reset role;
  out := out || pg_temp.chk('médico não vê o histórico de faturação', '0', n::text);

  -- 3) Recebimentos: con1 (parte 37,50) total; con2 (parte 50) parcial 40.
  out := out || pg_temp.chk('médico não regista recebimentos', 'bloqueado', pg_temp.tentar(u_med,
    format('select public.registar_recebimento_entidade(%L, current_date, %L, 77.5, %L)', e_medis, 'L1',
      jsonb_build_array(jsonb_build_object('consulta_id', con1, 'valor', 37.5)))));
  out := out || pg_temp.chk('linhas acima do total recusadas', 'bloqueado', pg_temp.tentar(u_adm,
    format('select public.registar_recebimento_entidade(%L, current_date, %L, 10, %L)', e_medis, 'L1',
      jsonb_build_array(jsonb_build_object('consulta_id', con1, 'valor', 37.5)))));
  perform pg_temp.como(u_adm);
  j := public.registar_recebimento_entidade(e_medis, current_date, 'LOTE-1', 80,
    jsonb_build_array(jsonb_build_object('consulta_id', con1, 'valor', 37.5),
                      jsonb_build_object('consulta_id', con2, 'valor', 40)));
  reset role;
  out := out || pg_temp.chk('resultado do recebimento', '1/1/2.50', (j->>'pagas') || '/' || (j->>'parciais') || '/' || (j->>'nao_atribuido'));
  select string_agg(estado_entidade, ',' order by inicio desc) into t from public.consultas where id in (con1, con2);
  out := out || pg_temp.chk('paga e parcial (fica enviada)', 'paga,enviada', t);
  out := out || pg_temp.chk('consulta já paga não recebe de novo', 'bloqueado', pg_temp.tentar(u_adm,
    format('select public.registar_recebimento_entidade(%L, current_date, %L, 5, %L)', e_medis, 'L2',
      jsonb_build_array(jsonb_build_object('consulta_id', con1, 'valor', 5)))));

  -- 4) Painel
  perform pg_temp.como(u_adm); j := public.painel_receita(c, current_date - 1, current_date + 1)->0; reset role;
  out := out || pg_temp.chk('painel: faturado 37,5+50', '87.50', j->>'faturado');
  out := out || pg_temp.chk('painel: recebido', '77.50', j->>'recebido');
  out := out || pg_temp.chk('painel: pendente', '10.00', j->>'pendente');
  out := out || pg_temp.chk('painel: por faturar (con3)', '37.50', j->>'por_faturar');
  out := out || pg_temp.chk('painel: divergências', '1', j->>'n_divergencias');
  out := out || pg_temp.chk('painel: aging 0-30', '10.00', j->'aging'->>'a0_30');
  out := out || pg_temp.chk('painel: prazo médio', '0', j->>'prazo_medio_dias');
  out := out || pg_temp.chk('médico não vê o painel', 'bloqueado', pg_temp.tentar(u_med,
    format('select public.painel_receita(%L, current_date - 1, current_date + 1)', c)));
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
