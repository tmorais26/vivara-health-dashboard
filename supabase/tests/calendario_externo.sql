-- Teste: calendário externo (endereço secreto só do próprio, horas ocupadas visíveis à equipa,
-- vagas evitam essas horas) e ligação privada com as consultas (sem nomes; iniciais opcionais).
-- Termina sempre com um erro que lista os resultados: tudo é revertido.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_med uuid := gen_random_uuid(); u_outro uuid := gen_random_uuid();
  u_adm uuid := gen_random_uuid();
  c uuid; m_med uuid; m_outro uuid; m_adm uuid; ut uuid; cal uuid := gen_random_uuid(); tok uuid; amanha date := (now() at time zone 'Europe/Lisbon')::date + 1;
  n int;
  caminho text; j jsonb; out text := '';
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
  declare n int;
  begin
    perform pg_temp.como(p_user);
    begin
      execute p_sql;
      get diagnostics n = row_count;
    exception when others then execute 'reset role'; return 'bloqueado';
    end;
    execute 'reset role';
    return case when n = 0 then 'sem_efeito' else 'ok' end;
  end $f$;
  create function pg_temp.contar(p_user uuid, p_sql text) returns text language plpgsql as $f$
  declare n int;
  begin perform pg_temp.como(p_user); execute p_sql into n; execute 'reset role'; return n::text; end $f$;
  create function pg_temp.feed(p_user uuid, p_tok uuid) returns text language plpgsql as $f$
  declare j jsonb;
  begin
    perform pg_temp.como(p_user);
    begin j := public.feed_calendario(p_tok); exception when others then execute 'reset role'; return 'bloqueado'; end;
    execute 'reset role'; return coalesce(j::text, 'null');
  end $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;

  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-cal-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_med, 'med'), (u_outro, 'outro'), (u_adm, 'adm')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-cal-clinica', 'Dona', 'administrativo');
  m_med := public.convidar_membro(c, 'teste-cal-med@vivara.invalid', 'Dra. Ana', 'medico');
  m_outro := public.convidar_membro(c, 'teste-cal-outro@vivara.invalid', 'Dr. Outro', 'medico');
  m_adm := public.convidar_membro(c, 'teste-cal-adm@vivara.invalid', 'Receção', 'administrativo');
  execute 'reset role';
  update public.membros set user_id = x.u, estado = 'ativo'
  from (values (m_med, u_med), (m_outro, u_outro), (m_adm, u_adm)) as x(m, u) where id = x.m;

  ut := gen_random_uuid();
  perform pg_temp.tentar(u_med, format('insert into public.utentes (id, espaco_id, nome, criado_por) values (%L,%L,%L,%L)',
    ut, c, 'Maria José da Silva', m_med));

  -- Horário do médico amanhã, 9h–12h; uma consulta às 9h.
  insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim)
  values (c, m_med, extract(isodow from amanha)::int, '09:00', '12:00');
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, estado)
  values (c, ut, m_med, (amanha + time '09:00') at time zone 'Europe/Lisbon', 30, 'agendada');

  -- 1) Calendário ligado
  out := out || pg_temp.chk('médico liga o seu calendário', 'ok', pg_temp.tentar(u_med,
    format('insert into public.calendarios_externos (id, espaco_id, membro_id, url) values (%L,%L,%L,%L)', cal, c, m_med, 'https://calendar.google.com/calendar/ical/x/private-abc/basic.ics')));
  out := out || pg_temp.chk('não liga calendário em nome de outro', 'bloqueado', pg_temp.tentar(u_outro,
    format('insert into public.calendarios_externos (espaco_id, membro_id, url) values (%L,%L,%L)', c, m_med, 'https://calendar.google.com/x.ics')));
  out := out || pg_temp.chk('endereço sem https é recusado', 'bloqueado', pg_temp.tentar(u_med,
    format('insert into public.calendarios_externos (espaco_id, membro_id, url) values (%L,%L,%L)', c, m_med, 'http://calendar.google.com/x.ics')));
  out := out || pg_temp.chk('outro médico não vê o endereço secreto', '0',
    pg_temp.contar(u_outro, 'select count(*) from public.calendarios_externos'));
  out := out || pg_temp.chk('receção não vê o endereço secreto', '0',
    pg_temp.contar(u_adm, 'select count(*) from public.calendarios_externos'));
  out := out || pg_temp.chk('dona não vê o endereço secreto', '0',
    pg_temp.contar(u_dona, 'select count(*) from public.calendarios_externos'));

  -- 2) Horas ocupadas (escritas pelo servidor): amanhã 10h–11h.
  out := out || pg_temp.chk('o browser não escreve horas ocupadas', 'bloqueado', pg_temp.tentar(u_med,
    format('insert into public.ocupacoes_externas (calendario_id, espaco_id, membro_id, de, ate) values (%L,%L,%L,now(),now()+interval ''1 hour'')', cal, c, m_med)));
  insert into public.ocupacoes_externas (calendario_id, espaco_id, membro_id, de, ate)
  values (cal, c, m_med, (amanha + time '10:00') at time zone 'Europe/Lisbon', (amanha + time '11:00') at time zone 'Europe/Lisbon');
  out := out || pg_temp.chk('receção vê que a hora está ocupada', '1',
    pg_temp.contar(u_adm, 'select count(*) from public.ocupacoes_externas'));
  select count(*) into n from public.vagas_livres(c, m_med, 30, amanha, amanha, 0);
  -- 9h–12h em passos de 15 min com 30 min: 9:00…11:30 = 11; sem 9:00/9:15 (consulta) e 9:45…10:45 (ocupado) = 11 - 2 - 5 = 4
  out := out || pg_temp.chk('vagas evitam consultas e horas ocupadas', '4', n::text);
  out := out || pg_temp.chk('10h30 não é oferecida', '0', (select count(*) from public.vagas_livres(c, m_med, 30, amanha, amanha, 0) v
    where v.inicio = (amanha + time '10:30') at time zone 'Europe/Lisbon')::text);
  out := out || pg_temp.chk('11h é oferecida', '1', (select count(*) from public.vagas_livres(c, m_med, 30, amanha, amanha, 0) v
    where v.inicio = (amanha + time '11:00') at time zone 'Europe/Lisbon')::text);
  out := out || pg_temp.chk('apagar o calendário apaga as horas ocupadas', 'ok', pg_temp.tentar(u_med,
    format('delete from public.calendarios_externos where id = %L', cal)));
  out := out || pg_temp.chk('sem calendário, 10h30 volta a ser oferecida', '1', (select count(*) from public.vagas_livres(c, m_med, 30, amanha, amanha, 0) v
    where v.inicio = (amanha + time '10:30') at time zone 'Europe/Lisbon')::text);

  -- 3) Ligação privada
  out := out || pg_temp.chk('médico cria a sua ligação privada', 'ok', pg_temp.tentar(u_med,
    format('insert into public.feeds_calendario (membro_id, espaco_id) values (%L,%L)', m_med, c)));
  select token into tok from public.feeds_calendario where membro_id = m_med;
  out := out || pg_temp.chk('outro médico não vê o token', '0',
    pg_temp.contar(u_outro, 'select count(*) from public.feeds_calendario'));
  out := out || pg_temp.chk('não cria ligação em nome de outro', 'bloqueado', pg_temp.tentar(u_outro,
    format('insert into public.feeds_calendario (membro_id, espaco_id) values (%L,%L)', m_med, c)));
  out := out || pg_temp.chk('um utilizador com sessão não chama o feed', 'bloqueado', pg_temp.feed(u_med, tok));
  out := out || pg_temp.chk('feed tem a consulta', '1', (pg_temp.feed(null, tok)::jsonb -> 'consultas' ->> 0 is not null)::int::text);
  out := out || pg_temp.chk('feed nunca tem o nome do utente', 'false', (pg_temp.feed(null, tok) like '%Maria%')::text);
  out := out || pg_temp.chk('feed sem iniciais por omissão', 'null', coalesce(pg_temp.feed(null, tok)::jsonb -> 'consultas' -> 0 ->> 'iniciais', 'null'));
  update public.feeds_calendario set iniciais = true where membro_id = m_med;
  out := out || pg_temp.chk('com iniciais ligadas: primeira e última', 'M.S.', pg_temp.feed(null, tok)::jsonb -> 'consultas' -> 0 ->> 'iniciais');
  out := out || pg_temp.chk('token desconhecido não devolve nada', 'null', pg_temp.feed(null, gen_random_uuid()));

  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
