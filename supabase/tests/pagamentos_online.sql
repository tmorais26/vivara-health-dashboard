-- Teste dos pagamentos online (Easypay). Tudo é revertido no fim.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid(); u_app uuid := gen_random_uuid();
  c uuid; m_medico uuid; m_admin uuid; ut uuid; j jsonb; ped uuid; tok uuid; n int; r text; out text := '';
begin
  create function pg_temp.como(p_user uuid) returns void language plpgsql as $f$
  begin
    if p_user is null then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
    else
      perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
    end if;
  end $f$;
  create function pg_temp.tentar(p_user uuid, p_sql text) returns text language plpgsql as $f$
  begin
    perform pg_temp.como(p_user);
    begin execute p_sql;
    exception when others then execute 'reset role'; return 'bloqueado'; end;
    execute 'reset role';
    return 'ok';
  end $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;
  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-pag-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_medico, 'medico'), (u_admin, 'admin'), (u_app, 'app')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-pag-clinica', 'Dona', 'administrativo');
  m_medico := public.convidar_membro(c, 'teste-pag-medico@vivara.invalid', 'Dr. Teste', 'medico');
  m_admin := public.convidar_membro(c, 'teste-pag-admin@vivara.invalid', 'Administrativa', 'administrativo');
  execute 'reset role';
  insert into public.utentes (espaco_id, nome, criado_por) values (c, 'Rui Pagador', m_medico) returning id into ut;

  out := out || pg_temp.chk('sem configuração não cria pedido', 'bloqueado', pg_temp.tentar(u_admin,
    format('select public.criar_pedido_pagamento(%L, null, 30, %L)', ut, 'Consulta')));
  out := out || pg_temp.chk('administrativa não configura', 'bloqueado', pg_temp.tentar(u_admin,
    format('select public.definir_pagamentos_online(%L, true, %L, %L, %L, %L, 7)', c, 'teste',
      '2b0f63e2-9fb5-4e52-aca0-b4bf0339bbe6', 'eae4aa59-8e5b-4ec2-887d-b02768481a92', '{mbw,mb,cc}')));
  out := out || pg_temp.chk('ligar sem chave recusado', 'bloqueado', pg_temp.tentar(u_dona,
    format('select public.definir_pagamentos_online(%L, true, %L, %L, null, %L, 7)', c, 'teste',
      '2b0f63e2-9fb5-4e52-aca0-b4bf0339bbe6', '{mbw,mb,cc}')));
  out := out || pg_temp.chk('dona configura', 'ok', pg_temp.tentar(u_dona,
    format('select public.definir_pagamentos_online(%L, true, %L, %L, %L, %L, 7)', c, 'teste',
      '2b0f63e2-9fb5-4e52-aca0-b4bf0339bbe6', 'eae4aa59-8e5b-4ec2-887d-b02768481a92', '{mbw,mb,cc}')));
  out := out || pg_temp.chk('dona volta a guardar sem reescrever a chave', 'ok', pg_temp.tentar(u_dona,
    format('select public.definir_pagamentos_online(%L, true, %L, %L, null, %L, 5)', c, 'teste',
      '2b0f63e2-9fb5-4e52-aca0-b4bf0339bbe6', '{mbw,mb}')));
  out := out || pg_temp.chk('autenticado não lê credenciais', 'bloqueado', pg_temp.tentar(u_dona,
    format('select * from public.easypay_credenciais(%L)', c)));
  out := out || pg_temp.chk('anon não lê credenciais', 'bloqueado', pg_temp.tentar(null,
    format('select * from public.easypay_credenciais(%L)', c)));
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
  select api_key into r from public.easypay_credenciais(c);
  execute 'reset role';
  out := out || pg_temp.chk('servidor lê a chave (cifrada no Vault)', 'eae4aa59-8e5b-4ec2-887d-b02768481a92', r);
  perform pg_temp.como(u_dona); select count(*) into n from public.pagamentos_config where api_key_id is not null; execute 'reset role';
  out := out || pg_temp.chk('dona vê a configuração', '1', n::text);
  perform pg_temp.como(u_medico); select count(*) into n from public.pagamentos_config; execute 'reset role';
  out := out || pg_temp.chk('médico não vê a configuração', '0', n::text);

  out := out || pg_temp.chk('médico não cria pedido', 'bloqueado', pg_temp.tentar(u_medico,
    format('select public.criar_pedido_pagamento(%L, null, 30, %L)', ut, 'Consulta')));
  perform pg_temp.como(u_admin); j := public.criar_pedido_pagamento(ut, null, 45.5, 'Consulta de rotina'); execute 'reset role';
  ped := (j->>'id')::uuid; tok := (j->>'token')::uuid;
  perform pg_temp.como(null); j := public.pedido_pagamento_por_token(tok); execute 'reset role';
  out := out || pg_temp.chk('página pública mostra pedido', 'pendente/45.50/Rui/true', (j->>'estado') || '/' || (j->>'valor') || '/' || (j->>'utente') || '/' || (j->>'teste'));
  out := out || pg_temp.chk('página só com métodos ativos', '["mbw", "mb"]', (j->'metodos')::text);
  out := out || pg_temp.chk('anon não regista tentativas', 'bloqueado', pg_temp.tentar(null,
    format('select public.registar_tentativa_pagamento(%L, %L, %L, null, null, null)', tok, 'ep-1', 'mbw')));
  out := out || pg_temp.chk('anon não confirma pagamentos', 'bloqueado', pg_temp.tentar(null,
    format('select public.confirmar_pagamento_online(%L, 45.5)', 'ep-1')));
  out := out || pg_temp.chk('autenticado não confirma pagamentos', 'bloqueado', pg_temp.tentar(u_dona,
    format('select public.confirmar_pagamento_online(%L, 45.5)', 'ep-1')));
  perform pg_temp.como(u_dona); select count(*) into n from public.pagamentos_tentativas; execute 'reset role';
  out := out || pg_temp.chk('tentativas invisíveis para utilizadores', '0', n::text);

  -- Servidor: MB WAY e referência; paga a referência
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
  perform public.registar_tentativa_pagamento(tok, 'ep-mbw', 'mbw', null, null, null);
  perform public.registar_tentativa_pagamento(tok, 'ep-mb', 'mb', '11683', '800000196', now() + interval '5 days');
  r := public.confirmar_pagamento_online('ep-mb', 45.5);
  execute 'reset role';
  out := out || pg_temp.chk('confirmação regista', 'pago', r);
  select count(*) into n from public.pagamentos where utente_id = ut and valor = 45.5 and metodo = 'multibanco' and online;
  out := out || pg_temp.chk('pagamento na conta corrente (online, multibanco)', '1', n::text);
  perform pg_temp.como(u_admin); j := public.conta_corrente(ut); execute 'reset role';
  out := out || pg_temp.chk('crédito na conta corrente', '45.50', (j->>'credito'));
  select count(*) into n from public.notificacoes where tipo = 'pagamento_online' and ref_id = ped;
  out := out || pg_temp.chk('avisa quem pediu e a dona', '2', n::text);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
  r := public.confirmar_pagamento_online('ep-mb', 45.5);
  execute 'reset role';
  out := out || pg_temp.chk('notificação repetida não duplica', 'ja_tratado', r);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
  r := public.confirmar_pagamento_online('ep-mbw', 45.5);
  execute 'reset role';
  out := out || pg_temp.chk('segundo método pago fica para devolver', 'duplicado', r);
  select count(*) into n from public.pagamentos where utente_id = ut;
  out := out || pg_temp.chk('só um pagamento registado', '1', n::text);
  perform pg_temp.como(null); j := public.pedido_pagamento_por_token(tok); execute 'reset role';
  out := out || pg_temp.chk('página mostra pago', 'pago', j->>'estado');

  -- Caixa fechada não bloqueia pagamentos online
  perform pg_temp.como(u_admin); j := public.criar_pedido_pagamento(ut, null, 10, 'Relatório'); execute 'reset role';
  insert into public.caixas (espaco_id, dia, aberta_por, fechada_em, fechada_por)
    values (c, (now() at time zone 'Europe/Lisbon')::date, m_admin, now(), m_admin);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
  perform public.registar_tentativa_pagamento((j->>'token')::uuid, 'ep-cc', 'cc', null, null, null);
  r := public.confirmar_pagamento_online('ep-cc', 10);
  execute 'reset role';
  out := out || pg_temp.chk('online entra com a caixa fechada', 'pago', r);

  -- Cancelar e app
  perform pg_temp.como(u_admin); j := public.criar_pedido_pagamento(ut, null, 20, 'Exame'); execute 'reset role';
  perform pg_temp.como(u_admin); perform public.cancelar_pedido_pagamento((j->>'id')::uuid); execute 'reset role';
  perform pg_temp.como(null); j := public.pedido_pagamento_por_token((j->>'token')::uuid); execute 'reset role';
  out := out || pg_temp.chk('cancelado deixa de se poder pagar', 'cancelado', j->>'estado');
  perform pg_temp.como(u_admin); j := public.criar_pedido_pagamento(ut, null, 15, 'Taxa'); execute 'reset role';
  insert into public.utente_contas (utente_id, user_id) values (ut, u_app);
  perform pg_temp.como(u_app); select count(*) into n from public.meus_pagamentos_app() where estado = 'pendente' and token is not null; execute 'reset role';
  out := out || pg_temp.chk('app vê o pagamento por fazer', '1', n::text);
  perform pg_temp.como(u_app); select count(*) into n from public.meus_pagamentos_app(); execute 'reset role';
  out := out || pg_temp.chk('app vê histórico sem cancelados', '3', n::text);
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
