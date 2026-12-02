-- Teste da ligação ao programa de faturação da clínica (fila de documentos). Tudo é revertido no fim.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_med uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid(); u_ind uuid := gen_random_uuid();
  c uuid; ind uuid; m_med uuid; m_adm uuid; ut uuid; p1 uuid; p2 uuid; p3 uuid; p4 uuid; d1 uuid; n int; t text; out text := '';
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
    (u_dona, 'teste-fp-dona@vivara.invalid', 'authenticated', 'authenticated'),
    (u_med, 'teste-fp-med@vivara.invalid', 'authenticated', 'authenticated'),
    (u_adm, 'teste-fp-adm@vivara.invalid', 'authenticated', 'authenticated'),
    (u_ind, 'teste-fp-ind@vivara.invalid', 'authenticated', 'authenticated');
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-fp', 'Dona', 'administrativo');
  m_med := public.convidar_membro(c, 'teste-fp-med@vivara.invalid', 'Dr. Fp', 'medico');
  m_adm := public.convidar_membro(c, 'teste-fp-adm@vivara.invalid', 'Rececao', 'administrativo');
  reset role;
  perform pg_temp.como(u_ind); ind := public.criar_espaco('individual', 'teste-fp-ind', 'Dra. Ind', 'medico'); reset role;
  insert into public.utentes (espaco_id, nome, email, nif, criado_por) values (c, 'Rita Fatura', 'rita-fp@vivara.invalid', '123456789', m_med) returning id into ut;

  -- Configuração
  out := out || pg_temp.chk('administrativa não configura', 'bloqueado', pg_temp.tentar(u_adm,
    format('select public.definir_faturacao_programa(%L, %L, null, %L, %L, true)', c, 'vendus', 'chave-teste-123', 'teste')));
  out := out || pg_temp.chk('médico individual não liga programa', 'bloqueado', pg_temp.tentar(u_ind,
    format('select public.definir_faturacao_programa(%L, %L, null, %L, %L, true)', ind, 'vendus', 'chave-teste-123', 'teste')));
  out := out || pg_temp.chk('InvoiceXpress sem conta recusado', 'bloqueado', pg_temp.tentar(u_dona,
    format('select public.definir_faturacao_programa(%L, %L, null, %L, %L, true)', c, 'invoicexpress', 'chave-teste-123', 'producao')));
  out := out || pg_temp.chk('administração liga Vendus', 'ok', pg_temp.tentar(u_dona,
    format('select public.definir_faturacao_programa(%L, %L, null, %L, %L, true)', c, 'vendus', 'chave-teste-123', 'teste')));
  out := out || pg_temp.chk('chave não legível pela equipa', 'bloqueado', pg_temp.tentar(u_dona,
    format('select * from public.faturacao_credenciais(%L)', c)));
  perform pg_temp.srv(); select fornecedor || '/' || modo || '/' || api_key into t from public.faturacao_credenciais(c); reset role;
  out := out || pg_temp.chk('servidor lê a chave', 'vendus/teste/chave-teste-123', t);

  -- Pagamento novo entra na fila; com número escrito à mão, não.
  perform pg_temp.como(u_adm);
  insert into public.pagamentos (espaco_id, utente_id, registado_por, valor, metodo) values (c, ut, m_adm, 50, 'mbway') returning id into p1;
  insert into public.pagamentos (espaco_id, utente_id, registado_por, valor, metodo, fatura_ref) values (c, ut, m_adm, 20, 'numerario', 'FR A/9') returning id into p2;
  reset role;
  select string_agg(tipo || ':' || estado, ',') into t from public.documentos_faturacao where pagamento_id = p1;
  out := out || pg_temp.chk('pagamento em fila', 'FR:pendente', t);
  select count(*) into n from public.documentos_faturacao where pagamento_id = p2;
  out := out || pg_temp.chk('com número manual não se emite', '0', n::text);
  perform pg_temp.como(u_med); select count(*) into n from public.documentos_faturacao where espaco_id = c; reset role;
  out := out || pg_temp.chk('médico não vê a fila', '0', n::text);

  -- Servidor reserva e conclui.
  out := out || pg_temp.chk('equipa não reserva a fila', 'bloqueado', pg_temp.tentar(u_adm,
    format('select * from public.reservar_documentos_faturacao(%L, 10)', c)));
  perform pg_temp.srv(); select count(*) into n from public.reservar_documentos_faturacao(c, 10); reset role;
  out := out || pg_temp.chk('reserva 1', '1', n::text);
  perform pg_temp.srv(); select count(*) into n from public.reservar_documentos_faturacao(c, 10); reset role;
  out := out || pg_temp.chk('não reserva duas vezes', '0', n::text);
  select id into d1 from public.documentos_faturacao where pagamento_id = p1;
  perform pg_temp.srv(); perform public.concluir_documento_faturacao(d1, 'FR 2026/1', '777', null); reset role;
  select d.estado || '/' || p.fatura_ref into t from public.documentos_faturacao d join public.pagamentos p on p.id = d.pagamento_id where d.id = d1;
  out := out || pg_temp.chk('emitida e número no pagamento', 'emitido/FR 2026/1', t);

  -- Anular pagamento com fatura emitida → nota de crédito.
  perform pg_temp.como(u_adm); update public.pagamentos set estado = 'anulado', anulado_motivo = 'Engano' where id = p1; reset role;
  select tipo || ':' || estado || ':' || motivo into t from public.documentos_faturacao where pagamento_id = p1 and tipo = 'NC';
  out := out || pg_temp.chk('nota de crédito em fila', 'NC:pendente:Engano', t);
  perform pg_temp.srv(); select string_agg(tipo, ',') into t from public.reservar_documentos_faturacao(c, 10); reset role;
  out := out || pg_temp.chk('reserva a NC (origem emitida)', 'NC', t);

  -- Anular antes de emitir → cancela, sem NC.
  perform pg_temp.como(u_adm);
  insert into public.pagamentos (espaco_id, utente_id, registado_por, valor, metodo) values (c, ut, m_adm, 30, 'cartao') returning id into p3;
  update public.pagamentos set estado = 'anulado', anulado_motivo = 'Duplicado' where id = p3;
  reset role;
  select string_agg(tipo || ':' || estado, ',') into t from public.documentos_faturacao where pagamento_id = p3;
  out := out || pg_temp.chk('anulado antes de emitir: cancelado', 'FR:cancelado', t);

  -- Erros: volta à fila até 5 tentativas; depois "erro"; repetir à mão.
  perform pg_temp.como(u_adm);
  insert into public.pagamentos (espaco_id, utente_id, registado_por, valor, metodo) values (c, ut, m_adm, 40, 'numerario') returning id into p4;
  reset role;
  for n in 1..5 loop
    perform pg_temp.srv(); perform public.reservar_documentos_faturacao(c, 10);
    perform public.concluir_documento_faturacao(d.id, null, null, 'Vendus: erro 500') from public.documentos_faturacao d where d.pagamento_id = p4;
    reset role;
  end loop;
  select estado || '/' || tentativas into t from public.documentos_faturacao where pagamento_id = p4;
  out := out || pg_temp.chk('5 falhas → erro', 'erro/5', t);
  out := out || pg_temp.chk('médico não pede fatura', 'bloqueado', pg_temp.tentar(u_med,
    format('select public.pedir_fatura_pagamento(%L)', p4)));
  out := out || pg_temp.chk('receção repete', 'ok', pg_temp.tentar(u_adm, format('select public.pedir_fatura_pagamento(%L)', p4)));
  select estado || '/' || tentativas into t from public.documentos_faturacao where pagamento_id = p4;
  out := out || pg_temp.chk('de novo em fila', 'pendente/0', t);

  -- Emissão automática desligada: pede-se à mão.
  perform pg_temp.como(u_dona); perform public.definir_faturacao_programa(c, 'vendus', null, null, 'teste', false); reset role;
  perform pg_temp.como(u_adm);
  insert into public.pagamentos (espaco_id, utente_id, registado_por, valor, metodo) values (c, ut, m_adm, 10, 'mbway') returning id into p2;
  reset role;
  select count(*) into n from public.documentos_faturacao where pagamento_id = p2;
  out := out || pg_temp.chk('sem automático: nada em fila', '0', n::text);
  out := out || pg_temp.chk('pedir à mão', 'ok', pg_temp.tentar(u_adm, format('select public.pedir_fatura_pagamento(%L)', p2)));
  out := out || pg_temp.chk('não pede duas vezes', 'bloqueado', pg_temp.tentar(u_adm, format('select public.pedir_fatura_pagamento(%L)', p2)));
  perform pg_temp.srv(); select count(*) into n from public.faturacao_credenciais(c); reset role;
  out := out || pg_temp.chk('chave mantém-se ao guardar sem a reescrever', '1', n::text);
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
