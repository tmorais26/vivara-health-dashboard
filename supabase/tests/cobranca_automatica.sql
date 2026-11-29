-- Teste da cobrança automática. Tudo é revertido no fim.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_med uuid := gen_random_uuid();
  c uuid; m_med uuid; m_dona uuid; ut uuid; ut2 uuid; ut3 uuid; ut_sem uuid;
  c_ok uuid; c_cedo uuid; c_pago uuid; c_manual uuid; c_sem uuid; tok uuid; n int; t text; out text := '';
begin
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;
  create function pg_temp.srv() returns void language plpgsql as $f$
  begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role'; end $f$;
  insert into auth.users (id, email, aud, role) values
    (u_dona, 'teste-cob-dona@vivara.invalid', 'authenticated', 'authenticated'),
    (u_med, 'teste-cob-med@vivara.invalid', 'authenticated', 'authenticated');
  perform set_config('request.jwt.claims', json_build_object('sub', u_dona, 'role', 'authenticated')::text, true);
  set local role authenticated;
  c := public.criar_espaco('clinica', 'teste-cob', 'Dona', 'administrativo');
  m_med := public.convidar_membro(c, 'teste-cob-med@vivara.invalid', 'Dr. Cob', 'medico');
  perform public.definir_pagamentos_online(c, true, 'teste', '2b0f63e2-9fb5-4e52-aca0-b4bf0339bbe6',
    'eae4aa59-8e5b-4ec2-887d-b02768481a92', '{mbw,mb,cc}', 30);
  reset role;
  select id into m_dona from public.membros where espaco_id = c and papel_admin is not null;
  insert into public.utentes (espaco_id, nome, email, criado_por) values (c, 'Ana Ok', 'ana@vivara.invalid', m_med) returning id into ut;
  insert into public.utentes (espaco_id, nome, email, criado_por) values (c, 'Bea Pagou', 'bea@vivara.invalid', m_med) returning id into ut2;
  insert into public.utentes (espaco_id, nome, email, criado_por) values (c, 'Rui Manual', 'rui@vivara.invalid', m_med) returning id into ut3;
  insert into public.utentes (espaco_id, nome, criado_por) values (c, 'Sem Email', m_med) returning id into ut_sem;
  -- realizada há 5 h, 60 € (deve cobrar)
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado)
    values (c, ut, m_med, now() - interval '5 hours', 30, m_med, 60, 'realizada') returning id into c_ok;
  -- realizada há 1 h (ainda dentro das 2 h de espera)
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado)
    values (c, ut, m_med, now() - interval '1 hour', 30, m_med, 40, 'realizada') returning id into c_cedo;
  -- realizada e paga ao balcão
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado)
    values (c, ut2, m_med, now() - interval '6 hours', 30, m_med, 50, 'realizada') returning id into c_pago;
  insert into public.pagamentos (espaco_id, utente_id, consulta_id, registado_por, valor, metodo)
    values (c, ut2, c_pago, m_dona, 50, 'numerario');
  -- realizada, mas a receção já pediu à mão depois da consulta
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado)
    values (c, ut3, m_med, now() - interval '6 hours', 30, m_med, 70, 'realizada') returning id into c_manual;
  insert into public.pedidos_pagamento (espaco_id, utente_id, valor, descricao, criado_por, expira_em)
    values (c, ut3, 70, 'Consulta', m_dona, now() + interval '30 days');
  -- utente sem email: cria pedido (fica para a app/receção) mas não há email
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado)
    values (c, ut_sem, m_med, now() - interval '5 hours', 30, m_med, 30, 'realizada') returning id into c_sem;

  perform pg_temp.srv();
  select count(*) into n from public.cobrancas_devidas() d where d.espaco_id = c;
  select string_agg(d.valor::text, ',' order by d.valor) into t from public.cobrancas_devidas() d where d.espaco_id = c;
  reset role;
  out := out || pg_temp.chk('devidas: só a de 5 h e a sem email (espera, balcão e manual excluídas)', '2/30.00,60.00', n || '/' || t);

  perform pg_temp.srv();
  tok := public.criar_pedido_auto(c_ok, 60);
  perform public.criar_pedido_auto(c_sem, 30);
  t := coalesce(public.criar_pedido_auto(c_ok, 60)::text, 'null');
  select count(*) into n from public.cobrancas_devidas() d where d.espaco_id = c;
  reset role;
  out := out || pg_temp.chk('segunda criação não duplica', 'null', t);
  out := out || pg_temp.chk('depois de criar, já não há devidas', '0', n::text);
  select descricao || '/' || (expira_em > now() + interval '29 days')::text into t from public.pedidos_pagamento where token = tok;
  out := out || pg_temp.chk('descrição sem dados clínicos e validade ≥ 30 dias', 'Consulta de ' || to_char((now() - interval '5 hours') at time zone 'Europe/Lisbon', 'DD/MM/YYYY') || '/true', t);

  perform pg_temp.srv();
  select string_agg(e.tipo || ':' || e.nome, ',' order by e.nome) into t from public.envios_cobranca_pendentes() e where e.espaco = 'teste-cob';
  reset role;
  out := out || pg_temp.chk('envio inicial só para quem tem email (o manual não é reenviado)', 'inicial:Ana Ok', t);
  perform pg_temp.srv(); perform public.marcar_envio_cobranca((select id from public.pedidos_pagamento where token = tok), 'inicial');
  select count(*) into n from public.envios_cobranca_pendentes() e where e.espaco = 'teste-cob'; reset role;
  out := out || pg_temp.chk('depois de enviado, nada até ao 1.º lembrete', '0', n::text);
  update public.pedidos_pagamento set criado_em = now() - interval '8 days' where token = tok;
  perform pg_temp.srv(); select string_agg(e.tipo, ',') into t from public.envios_cobranca_pendentes() e where e.espaco = 'teste-cob'; reset role;
  out := out || pg_temp.chk('aos 8 dias: 1.º lembrete', 'lembrete1', t);
  perform pg_temp.srv(); perform public.marcar_envio_cobranca((select id from public.pedidos_pagamento where token = tok), 'lembrete1');
  select count(*) into n from public.envios_cobranca_pendentes() e where e.espaco = 'teste-cob'; reset role;
  out := out || pg_temp.chk('lembrete1 enviado: nada até aos 15 dias', '0', n::text);
  update public.pedidos_pagamento set criado_em = now() - interval '16 days' where token = tok;
  perform pg_temp.srv(); select string_agg(e.tipo, ',') into t from public.envios_cobranca_pendentes() e where e.espaco = 'teste-cob'; reset role;
  out := out || pg_temp.chk('aos 16 dias: 2.º lembrete', 'lembrete2', t);
  perform pg_temp.srv(); perform public.marcar_envio_cobranca((select id from public.pedidos_pagamento where token = tok), 'lembrete2');
  select count(*) into n from public.envios_cobranca_pendentes() e where e.espaco = 'teste-cob'; reset role;
  out := out || pg_temp.chk('depois do 2.º lembrete não envia mais', '0', n::text);

  -- pago entretanto: deixa de receber lembretes
  update public.pedidos_pagamento set lembrete2_em = null where token = tok;
  update public.pedidos_pagamento set estado = 'pago' where token = tok;
  perform pg_temp.srv(); select count(*) into n from public.envios_cobranca_pendentes() e where e.espaco = 'teste-cob'; reset role;
  out := out || pg_temp.chk('pago não recebe lembretes', '0', n::text);

  -- desligar a cobrança automática
  perform set_config('request.jwt.claims', json_build_object('sub', u_dona, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.definir_cobranca_auto(c, false, 2, 7, 15);
  reset role;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado)
    values (c, ut, m_med, now() - interval '7 hours', 30, m_med, 60, 'realizada');
  perform pg_temp.srv(); select count(*) into n from public.cobrancas_devidas() d where d.espaco_id = c; reset role;
  out := out || pg_temp.chk('desligada: não cria pedidos', '0', n::text);
  perform set_config('request.jwt.claims', json_build_object('sub', u_med, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.definir_cobranca_auto(c, true, 2, 7, 15); t := 'ok'; exception when others then t := 'bloqueado'; end;
  reset role;
  out := out || pg_temp.chk('médico não altera a configuração', 'bloqueado', t);

  -- segredo do cron
  perform pg_temp.srv();
  out := out || pg_temp.chk('segredo errado recusado', 'false', public.validar_segredo_cron('x')::text);
  reset role;
  out := out || pg_temp.chk('segredo certo aceite', 'true',
    public.validar_segredo_cron((select decrypted_secret from vault.decrypted_secrets where name = 'cron_cobrancas'))::text);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;
  begin perform public.validar_segredo_cron('x'); t := 'ok'; exception when others then t := 'bloqueado'; end;
  begin perform public.cobrancas_devidas(); t := t || '/ok'; exception when others then t := t || '/bloqueado'; end;
  reset role;
  out := out || pg_temp.chk('anon não usa as funções do servidor', 'bloqueado/bloqueado', t);
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
