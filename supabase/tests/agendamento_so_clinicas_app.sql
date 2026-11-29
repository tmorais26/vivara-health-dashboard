-- Teste: agendamento online só em clínicas e marcação pela app do utente. Tudo é revertido no fim.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid(); u_app uuid := gen_random_uuid();
  u_ind uuid := gen_random_uuid(); u_estranho uuid := gen_random_uuid();
  c uuid; ind uuid; m_medico uuid; m_ind uuid; s uuid; ut uuid; ut_ind uuid; con uuid; tok uuid; j jsonb; v timestamptz; n int; out text := '';
begin
  create function pg_temp.como(p_user uuid) returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end $f$;
  create function pg_temp.tentar(p_user uuid, p_sql text) returns text language plpgsql as $f$
  begin
    if p_user is null then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
    else perform pg_temp.como(p_user); end if;
    begin execute p_sql;
    exception when others then execute 'reset role'; return 'bloqueado'; end;
    execute 'reset role';
    return 'ok';
  end $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;
  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-sca-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_medico, 'medico'), (u_app, 'app'), (u_ind, 'ind'), (u_estranho, 'estranho')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-sca-clinica', 'Dona', 'administrativo');
  m_medico := public.convidar_membro(c, 'teste-sca-medico@vivara.invalid', 'Dr. Teste', 'medico');
  execute 'reset role';
  perform pg_temp.como(u_ind);
  ind := public.criar_espaco('individual', 'teste-sca-ind', 'Dra. Sozinha', 'medico');
  execute 'reset role';
  select id into m_ind from public.membros where espaco_id = ind;
  insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim)
    select c, m_medico, d, '09:00', '12:00' from generate_series(1,7) d;
  insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim)
    select ind, m_ind, d, '09:00', '12:00' from generate_series(1,7) d;
  insert into public.servicos (espaco_id, nome, preco, duracao_min, iva_taxa, iva_isencao, online)
    values (c, 'Consulta', 60, 30, 0, 'Isento', true) returning id into s;
  update public.espacos set slug = 'teste-sca', marcacao_online = true where id = c;
  update public.membros set marcacao_online = true where id = m_medico;

  -- Médicos individuais não têm marcação online nem alteração pelo utente
  out := out || pg_temp.chk('individual não liga marcação online', 'bloqueado', pg_temp.tentar(u_ind,
    format('update public.espacos set slug = %L, marcacao_online = true where id = %L', 'teste-sca-ind', ind)));
  insert into public.utentes (espaco_id, nome, criado_por) values (ind, 'Utente Ind', m_ind) returning id into ut_ind;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por)
    values (ind, ut_ind, m_ind, ((current_date + 5) + time '10:00') at time zone 'Europe/Lisbon', 30, m_ind) returning confirmacao_token into tok;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
  j := public.consulta_por_token(tok);
  select count(*) into n from public.vagas_por_token(tok, current_date, current_date + 10);
  execute 'reset role';
  out := out || pg_temp.chk('consulta de individual: utente não altera', 'false', j->>'pode_alterar');
  out := out || pg_temp.chk('consulta de individual: sem vagas para mudar', '0', n::text);

  -- App: utente ligado à clínica
  insert into public.utentes (espaco_id, nome, telefone, criado_por) values (c, 'Joana App', '912345678', m_medico) returning id into ut;
  insert into public.utente_contas (utente_id, user_id) values (ut, u_app);
  perform pg_temp.como(u_app);
  select count(*) into n from public.minhas_clinicas_app() where marcacao_online and slug = 'teste-sca';
  select min(x) into v from public.vagas_online('teste-sca', s, m_medico, current_date, current_date + 10) x;
  execute 'reset role';
  out := out || pg_temp.chk('app vê a clínica com marcação online', '1', n::text);
  out := out || pg_temp.chk('app vê vagas do médico', 'true', (v is not null)::text);
  out := out || pg_temp.chk('anon não marca pela app', 'bloqueado', pg_temp.tentar(null,
    format('select public.marcar_app(%L, %L, %L, %L, null)', 'teste-sca', s, m_medico, v)));
  out := out || pg_temp.chk('conta não ligada à clínica não marca', 'bloqueado', pg_temp.tentar(u_estranho,
    format('select public.marcar_app(%L, %L, %L, %L, null)', 'teste-sca', s, m_medico, v)));
  out := out || pg_temp.chk('hora fora do horário recusada', 'bloqueado', pg_temp.tentar(u_app,
    format('select public.marcar_app(%L, %L, %L, %L, null)', 'teste-sca', s, m_medico, ((current_date + 3) + time '20:00') at time zone 'Europe/Lisbon')));
  perform pg_temp.como(u_app); j := public.marcar_app('teste-sca', s, m_medico, v, 'Dor nas costas');
  select count(*) into n from public.meus_pedidos_app() where estado = 'pendente'; execute 'reset role';
  out := out || pg_temp.chk('modo pedido: fica pendente', 'pendente', j->>'estado');
  out := out || pg_temp.chk('app vê o pedido pendente', '1', n::text);
  select count(*) into n from public.marcacoes_online where utente_id = ut and telefone = '912345678';
  out := out || pg_temp.chk('pedido ligado ao utente existente', '1', n::text);
  out := out || pg_temp.chk('mesma vaga outra vez recusada', 'bloqueado', pg_temp.tentar(u_app,
    format('select public.marcar_app(%L, %L, %L, %L, null)', 'teste-sca', s, m_medico, v)));

  update public.espacos set marcacao_auto = true where id = c;
  perform pg_temp.como(u_app); j := public.marcar_app('teste-sca', s, m_medico, v + interval '1 day', null); execute 'reset role';
  out := out || pg_temp.chk('modo automático: fica marcada com ligação', 'marcada/true', (j->>'estado') || '/' || (j->>'token' is not null)::text);
  select count(*) into n from public.utentes where espaco_id = c;
  out := out || pg_temp.chk('sem utentes duplicados', '1', n::text);
  select count(*) into n from public.consultas where utente_id = ut and inicio = v + interval '1 day';
  out := out || pg_temp.chk('consulta na ficha do utente', '1', n::text);
  perform pg_temp.como(u_app); select count(*) into n from public.minhas_consultas_app(); execute 'reset role';
  out := out || pg_temp.chk('app vê a nova consulta', '1', n::text);
  select count(*) into n from public.notificacoes where tipo = 'marcacao_online' and (detalhe->>'app')::boolean;
  out := out || pg_temp.chk('equipa avisada (2 pedidos x médico + dona)', '4', n::text);
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
