-- Teste do utente a alterar a consulta (ligação pessoal e app). Tudo é revertido no fim.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid(); u_app uuid := gen_random_uuid();
  c uuid; m_medico uuid; ut uuid; ut2 uuid; con uuid; con2 uuid; tok uuid; j jsonb; v timestamptz; n int; out text := '';
begin
  create function pg_temp.como(p_user uuid) returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end $f$;
  create function pg_temp.anon() returns void language plpgsql as $f$
  begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $f$;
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
  select x.id, 'teste-alt-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_medico, 'medico'), (u_app, 'app')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-alt-clinica', 'Dona', 'administrativo');
  m_medico := public.convidar_membro(c, 'teste-alt-medico@vivara.invalid', 'Dr. Teste', 'medico');
  execute 'reset role';
  insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim)
    select c, m_medico, d, '09:00', '12:00' from generate_series(1,7) d;
  insert into public.utentes (espaco_id, nome, criado_por) values (c, 'Ana Utente', m_medico) returning id into ut;
  insert into public.utentes (espaco_id, nome, criado_por) values (c, 'Outro Utente', m_medico) returning id into ut2;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por)
    values (c, ut, m_medico, ((current_date + 5) + time '10:00') at time zone 'Europe/Lisbon', 30, m_medico) returning id, confirmacao_token into con, tok;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por)
    values (c, ut2, m_medico, ((current_date + 6) + time '09:00') at time zone 'Europe/Lisbon', 30, m_medico) returning id into con2;

  perform pg_temp.anon(); j := public.consulta_por_token(tok); execute 'reset role';
  out := out || pg_temp.chk('pode alterar (5 dias antes, limite 24h)', 'true', j->>'pode_alterar');
  perform pg_temp.anon();
  select count(*), min(x) into n, v from public.vagas_por_token(tok, current_date, current_date + 10) x;
  execute 'reset role';
  out := out || pg_temp.chk('há vagas para escolher', 'true', (n > 10)::text);
  out := out || pg_temp.chk('vaga ocupada por outro utente recusada', 'bloqueado', pg_temp.tentar(
    format('select public.reagendar_por_token(%L, %L)', tok, ((current_date + 6) + time '09:00') at time zone 'Europe/Lisbon')));
  out := out || pg_temp.chk('hora fora do horário recusada', 'bloqueado', pg_temp.tentar(
    format('select public.reagendar_por_token(%L, %L)', tok, ((current_date + 6) + time '20:00') at time zone 'Europe/Lisbon')));
  out := out || pg_temp.chk('reagenda para vaga livre', 'ok', pg_temp.tentar(format('select public.reagendar_por_token(%L, %L)', tok, v)));
  select count(*) into n from public.consultas where id = con and inicio = v and confirmacao = 'pendente';
  out := out || pg_temp.chk('consulta mudou de hora (confirmação volta a pendente)', '1', n::text);
  select count(*) into n from public.notificacoes where tipo = 'consulta_alterada' and ref_id = con;
  out := out || pg_temp.chk('avisa o médico e a dona', '2', n::text);
  update public.espacos set alteracao_ate_h = 168 where id = c;
  perform pg_temp.anon(); j := public.consulta_por_token(tok); execute 'reset role';
  out := out || pg_temp.chk('dentro do limite da clínica: já não altera', 'false', j->>'pode_alterar');
  out := out || pg_temp.chk('e o pedido direto é recusado', 'bloqueado', pg_temp.tentar(format('select public.reagendar_por_token(%L, %L)', tok, v + interval '1 hour')));

  -- App do utente
  insert into public.utente_contas (utente_id, user_id) values (ut, u_app);
  perform pg_temp.como(u_app); select count(*) into n from public.minhas_consultas_app(); execute 'reset role';
  out := out || pg_temp.chk('app vê só as suas consultas', '1', n::text);
  out := out || pg_temp.chk('anon não usa a função da app', 'bloqueado', pg_temp.tentar('select * from public.minhas_consultas_app()'));
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
