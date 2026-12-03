-- Teste dos insights financeiros (médico individual) e do bloqueio dos pagamentos online fora de
-- clínicas. Esperado: faturado=100.00 realizadas=2 faltas=1 minutos=90 perdido=50.00 utentes=2
-- novos=1 antes.faturado=50.00; pagamentos online individual: bloqueado. Tudo é revertido.
do $do$
declare u uuid := gen_random_uuid(); e uuid; m uuid; ut uuid; ut2 uuid; j jsonb; ok text; out text := '';
  d0 date := date_trunc('month', current_date)::date;
begin
  insert into auth.users (id, email, aud, role) values (u, 'teste-ins@vivara.invalid', 'authenticated', 'authenticated');
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
  e := public.criar_espaco('individual', 'teste-ins', 'Dra. Ins', 'medico');
  reset role;
  select id into m from public.membros where espaco_id = e;
  insert into public.utentes (espaco_id, nome, criado_por) values (e, 'A', m) returning id into ut;
  insert into public.utentes (espaco_id, nome, criado_por) values (e, 'B', m) returning id into ut2;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, estado) values
    (e, ut, m, (d0 + time '10:00') at time zone 'Europe/Lisbon', 30, m, 60, 'realizada'),
    (e, ut2, m, (d0 + time '11:00') at time zone 'Europe/Lisbon', 60, m, 40, 'realizada'),
    (e, ut2, m, (d0 + time '12:00') at time zone 'Europe/Lisbon', 30, m, 50, 'falta'),
    (e, ut, m, ((d0 - 10) + time '10:00') at time zone 'Europe/Lisbon', 30, m, 50, 'realizada');
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.insights_financeiros(e, d0, (d0 + interval '1 month - 1 day')::date);
  begin
    perform public.definir_pagamentos_online(e, false, 'teste', null, null, '{mb}', 7); ok := 'ok';
  exception when others then ok := 'bloqueado'; end;
  reset role;
  out := format(E'faturado=%s realizadas=%s faltas=%s minutos=%s perdido=%s utentes=%s novos=%s antes.faturado=%s\npagamentos online individual: %s',
    j->'atual'->>'faturado', j->'atual'->>'realizadas', j->'atual'->>'faltas', j->'atual'->>'minutos', j->'atual'->>'perdido_faltas',
    j->'atual'->>'utentes', j->>'novos_utentes', j->'antes'->>'faturado', ok);
  raise exception E'RESULTADOS (revertido)\n%\n%', out,
    case when out = E'faturado=100.00 realizadas=2 faltas=1 minutos=90 perdido=50.00 utentes=2 novos=1 antes.faturado=50.00\npagamentos online individual: bloqueado'
      then 'OK    | valores esperados' else 'FALHA | valores diferentes do esperado' end;
end $do$;
