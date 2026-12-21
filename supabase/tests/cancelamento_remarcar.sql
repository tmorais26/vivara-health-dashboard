-- Teste da consulta cancelada pelo consultório: o utente pode escolher nova hora pela ligação
-- pessoal; quando é o utente a desmarcar, não. Tudo é revertido no fim.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_app uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid();
  c uuid; m_medico uuid; ut uuid; con uuid; con2 uuid; tok uuid; tok2 uuid; j jsonb; v timestamptz; n int; out text := '';
begin
  create function pg_temp.anon() returns void language plpgsql as $f$
  begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $f$;
  create function pg_temp.como(p_user uuid) returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end $f$;
  create function pg_temp.tentar(p_sql text) returns text language plpgsql as $f$
  begin
    perform pg_temp.anon();
    begin execute p_sql;
    exception when others then execute 'reset role'; return 'bloqueado'; end;
    execute 'reset role';
    return 'ok';
  end $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;
  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-canc-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_app, 'app'), (u_medico, 'medico')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-canc-clinica', 'Dona', 'administrativo');
  m_medico := public.convidar_membro(c, 'teste-canc-medico@vivara.invalid', 'Dr. Teste', 'medico');
  execute 'reset role';
  insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim)
    select c, m_medico, d, '09:00', '12:00' from generate_series(1,7) d;
  insert into public.utentes (espaco_id, nome, email, criado_por) values (c, 'Ana Utente', 'ana@vivara.invalid', m_medico) returning id into ut;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por)
    values (c, ut, m_medico, ((current_date + 5) + time '10:00') at time zone 'Europe/Lisbon', 30, m_medico) returning id, confirmacao_token into con, tok;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por)
    values (c, ut, m_medico, ((current_date + 7) + time '10:00') at time zone 'Europe/Lisbon', 30, m_medico) returning id, confirmacao_token into con2, tok2;

  -- O consultório cancela.
  update public.consultas set estado = 'cancelada' where id = con;
  out := out || pg_temp.chk('regista o cancelamento pelo consultório', 'true',
    (select (cancelada_pela_clinica_em is not null)::text from public.consultas where id = con));
  perform pg_temp.anon(); j := public.consulta_por_token(tok); execute 'reset role';
  out := out || pg_temp.chk('ligação: pode escolher nova hora', 'true', j->>'pode_remarcar');
  out := out || pg_temp.chk('dados para o email (só servidor)', '1',
    (select count(*)::text from public.dados_email_cancelamento(con) d where d.email = 'ana@vivara.invalid' and d.pode_remarcar));
  out := out || pg_temp.chk('anon não lê os dados do email', 'bloqueado', pg_temp.tentar(format('select * from public.dados_email_cancelamento(%L)', con)));
  perform pg_temp.anon();
  select count(*), min(x) into n, v from public.vagas_por_token(tok, current_date, current_date + 10) x;
  execute 'reset role';
  out := out || pg_temp.chk('há vagas para escolher', 'true', (n > 5)::text);
  out := out || pg_temp.chk('escolhe nova hora', 'ok', pg_temp.tentar(format('select public.reagendar_por_token(%L, %L)', tok, v)));
  out := out || pg_temp.chk('consulta volta a marcada na nova hora', '1',
    (select count(*)::text from public.consultas where id = con and estado = 'agendada' and inicio = v and cancelada_pela_clinica_em is null));
  out := out || pg_temp.chk('consultório avisado (consulta_alterada)', 'true',
    ((select count(*) from public.notificacoes where tipo = 'consulta_alterada' and ref_id = con) > 0)::text);

  -- Quando é o utente a desmarcar, não há «escolher nova hora».
  perform pg_temp.anon(); perform public.responder_confirmacao(tok2, false); execute 'reset role';
  perform pg_temp.anon(); j := public.consulta_por_token(tok2); execute 'reset role';
  out := out || pg_temp.chk('desmarcada pelo utente: sem remarcar', 'false', j->>'pode_remarcar');
  out := out || pg_temp.chk('e o pedido direto é recusado', 'bloqueado', pg_temp.tentar(format('select public.reagendar_por_token(%L, %L)', tok2, v + interval '1 hour')));

  -- App do utente vê o estado.
  update public.consultas set estado = 'cancelada' where id = con;
  insert into public.utente_contas (utente_id, user_id) values (ut, u_app);
  perform pg_temp.como(u_app);
  select count(*) into n from public.minhas_consultas_app() x where x.consulta_id = con and x.pode_remarcar and x.cancelada_pela_clinica_em is not null;
  execute 'reset role';
  out := out || pg_temp.chk('app sabe que foi o consultório e que pode remarcar', '1', n::text);
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
