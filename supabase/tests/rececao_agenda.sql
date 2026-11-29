-- Teste da receção e agenda: horários, ausências, sobreposições e chegada do utente.
-- Termina sempre com um erro que lista os resultados: tudo é revertido.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid(); u_med2 uuid := gen_random_uuid();
  c uuid; m_medico uuid; m_admin uuid; ut uuid; con uuid; n int; m_dona uuid; m_med2 uuid; con2 uuid; out text := '';
begin
  create function pg_temp.como(p_user uuid) returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end $f$;
  create function pg_temp.tentar(p_user uuid, p_sql text) returns text language plpgsql as $f$
  declare n int;
  begin
    perform pg_temp.como(p_user);
    begin execute p_sql; get diagnostics n = row_count;
    exception when others then execute 'reset role'; return 'bloqueado'; end;
    execute 'reset role';
    return 'ok';
  end $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;
  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-rec-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_medico, 'medico'), (u_admin, 'admin'), (u_med2, 'med2')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-rec-clinica', 'Dona', 'administrativo');
  m_medico := public.convidar_membro(c, 'teste-rec-medico@vivara.invalid', 'Dr. Teste', 'medico');
  m_admin := public.convidar_membro(c, 'teste-rec-admin@vivara.invalid', 'Administrativa', 'administrativo');
  m_med2 := public.convidar_membro(c, 'teste-rec-med2@vivara.invalid', 'Dra. Dois', 'medico');
  execute 'reset role';
  ut := gen_random_uuid();
  perform pg_temp.tentar(u_medico, format('insert into public.utentes (id, espaco_id, nome, criado_por) values (%L,%L,%L,%L)', ut, c, 'Joana Teste', m_medico));

  select id into m_dona from public.membros where espaco_id = c and user_id = u_dona;
  out := out || pg_temp.chk('administrativa define horário do médico', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim) values (%L,%L,1,%L,%L)', c, m_medico, '09:00', '13:00')));
  out := out || pg_temp.chk('médico define o próprio horário', 'ok', pg_temp.tentar(u_medico,
    format('insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim) values (%L,%L,2,%L,%L)', c, m_medico, '14:00', '18:00')));
  out := out || pg_temp.chk('médico não mexe no horário da administrativa', 'bloqueado', pg_temp.tentar(u_medico,
    format('insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim) values (%L,%L,3,%L,%L)', c, m_admin, '09:00', '10:00')));
  out := out || pg_temp.chk('fim antes do início recusado', 'bloqueado', pg_temp.tentar(u_admin,
    format('insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim) values (%L,%L,4,%L,%L)', c, m_medico, '13:00', '09:00')));
  out := out || pg_temp.chk('administrativa marca ausência', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.ausencias (espaco_id, membro_id, de, ate, motivo) values (%L,%L,now() + interval %L, now() + interval %L, %L)', c, m_medico, '10 days', '15 days', 'Férias')));

  con := gen_random_uuid();
  out := out || pg_temp.chk('administrativa marca consulta', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.consultas (id, espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por) values (%L,%L,%L,%L,date_trunc(%L, now()) + interval %L,30,%L)', con, c, ut, m_medico, 'hour', '1 day', m_admin)));
  out := out || pg_temp.chk('sobreposição recusada na BD', 'bloqueado', pg_temp.tentar(u_admin,
    format('insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por) values (%L,%L,%L,date_trunc(%L, now()) + interval %L,30,%L)', c, ut, m_medico, 'hour', '1 day 15 minutes', m_admin)));
  out := out || pg_temp.chk('logo a seguir é permitido', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por) values (%L,%L,%L,date_trunc(%L, now()) + interval %L,30,%L)', c, ut, m_medico, 'hour', '1 day 30 minutes', m_admin)));
  out := out || pg_temp.chk('reagendar para cima de outra recusado', 'bloqueado', pg_temp.tentar(u_admin,
    format('update public.consultas set inicio = inicio + interval %L where id = %L', '20 minutes', con)));
  out := out || pg_temp.chk('reagendar para hora livre', 'ok', pg_temp.tentar(u_admin,
    format('update public.consultas set inicio = inicio + interval %L where id = %L', '2 hours', con)));
  out := out || pg_temp.chk('outra pessoa no mesmo horário com outro profissional', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por) values (%L,%L,%L,date_trunc(%L, now()) + interval %L,30,%L)', c, ut, m_med2, 'hour', '1 day 2 hours', m_admin)));

  out := out || pg_temp.chk('receção marca chegou', 'ok', pg_temp.tentar(u_admin,
    format('update public.consultas set presenca = %L where id = %L', 'chegou', con)));
  select count(*) into n from public.consultas where id = con and chegou_em is not null;
  out := out || pg_temp.chk('hora de chegada registada', '1', n::text);
  select count(*) into n from public.notificacoes where tipo = 'utente_chegou' and ref_id = con;
  out := out || pg_temp.chk('médico avisado da chegada', '1', n::text);
  perform pg_temp.tentar(u_medico, format('update public.consultas set estado = %L where id = %L', 'realizada', con));
  select count(*) into n from public.consultas where id = con and presenca is null;
  out := out || pg_temp.chk('ao fechar, sai da sala de espera', '1', n::text);
  select id into con2 from public.consultas where profissional_id = m_med2 and utente_id = ut limit 1;
  out := out || pg_temp.chk('estado inválido de presença recusado', 'bloqueado', pg_temp.tentar(u_admin,
    format('update public.consultas set presenca = %L where id = %L', 'xpto', con2)));

  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
