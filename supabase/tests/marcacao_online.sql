-- Teste da marcação online: página pública, vagas, pedido, aceitação e modo automático.
-- Termina sempre com um erro que lista os resultados: tudo é revertido.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid();
  c uuid; m_medico uuid; m_admin uuid; s uuid; j jsonb; v timestamptz; v2 timestamptz; ped uuid; con uuid; n int; out text := '';
begin
  create function pg_temp.como(p_user uuid) returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end $f$;
  create function pg_temp.anon() returns void language plpgsql as $f$
  begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $f$;
  create function pg_temp.tentar(p_user uuid, p_sql text) returns text language plpgsql as $f$
  begin
    if p_user is null then perform pg_temp.anon(); else perform pg_temp.como(p_user); end if;
    begin execute p_sql;
    exception when others then execute 'reset role'; return 'bloqueado'; end;
    execute 'reset role';
    return 'ok';
  end $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;
  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-mo-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_medico, 'medico'), (u_admin, 'admin')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-mo-clinica', 'Dona', 'administrativo');
  m_medico := public.convidar_membro(c, 'teste-mo-medico@vivara.invalid', 'Dr. Teste', 'medico');
  m_admin := public.convidar_membro(c, 'teste-mo-admin@vivara.invalid', 'Administrativa', 'administrativo');
  execute 'reset role';
  insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim)
    select c, m_medico, d, '09:00', '12:00' from generate_series(1,7) d;
  insert into public.servicos (espaco_id, nome, preco, duracao_min, iva_taxa, iva_isencao, online) values (c, 'Primeira consulta', 80, 60, 0, 'Isento', true) returning id into s;

  perform pg_temp.anon(); j := public.pagina_marcacao('teste-mo'); execute 'reset role';
  out := out || pg_temp.chk('desligada: página não existe', 'null', coalesce(j::text, 'null'));
  update public.espacos set slug = 'teste-mo', marcacao_online = true where id = c;
  perform pg_temp.como(u_medico); perform public.definir_marcacao_membro(m_medico, true); execute 'reset role';
  out := out || pg_temp.chk('administrativa não liga outro profissional', 'bloqueado', pg_temp.tentar(u_admin, format('select public.definir_marcacao_membro(%L, true)', m_medico)));
  perform pg_temp.anon(); j := public.pagina_marcacao('teste-mo'); execute 'reset role';
  out := out || pg_temp.chk('página mostra 1 serviço e 1 profissional', '1/1', jsonb_array_length(j->'servicos') || '/' || jsonb_array_length(j->'profissionais'));
  out := out || pg_temp.chk('página não expõe dados de utentes', 'false', (j::text ~ 'utente')::text);
  perform pg_temp.anon();
  select min(x), count(*) into v, n from public.vagas_online('teste-mo', s, m_medico, current_date, current_date + 7) x;
  execute 'reset role';
  out := out || pg_temp.chk('há vagas', 'true', (n >= 9)::text);

  out := out || pg_temp.chk('sem consentimento recusado', 'bloqueado', pg_temp.tentar(null,
    format('select public.marcar_online(%L,%L,%L,%L,%L,%L,%L,null,null,false)', 'teste-mo', s, m_medico, v, 'Maria Silva', 'maria@example.com', '912345678')));
  perform pg_temp.anon();
  j := public.marcar_online('teste-mo', s, m_medico, v, 'Maria Silva', 'maria@example.com', '912345678', null, 'Dores de cabeça', true);
  select count(*) into n from public.marcacoes_online;
  execute 'reset role';
  out := out || pg_temp.chk('anon não lê pedidos', '0', n::text);
  out := out || pg_temp.chk('pedido pendente', 'pendente', j->>'estado');
  out := out || pg_temp.chk('mesma vaga outra vez recusada', 'bloqueado', pg_temp.tentar(null,
    format('select public.marcar_online(%L,%L,%L,%L,%L,%L,%L,null,null,true)', 'teste-mo', s, m_medico, v, 'Outro', null, '933333333')));
  out := out || pg_temp.chk('vaga a meio (15 min) bloqueada', 'bloqueado', pg_temp.tentar(null,
    format('select public.marcar_online(%L,%L,%L,%L,%L,%L,%L,null,null,true)', 'teste-mo', s, m_medico, v + interval '15 minutes', 'Outro', null, '933333333')));
  select count(*) into n from public.notificacoes where tipo = 'marcacao_online' and detalhe->>'nome' = 'Maria Silva';
  out := out || pg_temp.chk('avisa médico, dona e administrativa', '3', n::text);
  select id into ped from public.marcacoes_online where espaco_id = c;
  out := out || pg_temp.chk('administrativa aceita', 'ok', pg_temp.tentar(u_admin, format('select public.decidir_marcacao(%L, true)', ped)));
  select consulta_id into con from public.marcacoes_online where id = ped;
  select count(*) into n from public.consultas c2 join public.utentes u on u.id = c2.utente_id where c2.id = con and u.nome = 'Maria Silva' and c2.valor = 80;
  out := out || pg_temp.chk('consulta e utente criados', '1', n::text);

  update public.espacos set marcacao_auto = true where id = c;
  perform pg_temp.anon();
  select min(x) into v2 from public.vagas_online('teste-mo', s, m_medico, current_date, current_date + 7) x;
  j := public.marcar_online('teste-mo', s, m_medico, v2, 'Maria Silva', null, '912 345 678', null, null, true);
  execute 'reset role';
  out := out || pg_temp.chk('modo automático: marcada', 'marcada', j->>'estado');
  out := out || pg_temp.chk('devolve ligação de confirmação', 'true', (j->>'token' is not null)::text);
  select count(*) into n from public.utentes where espaco_id = c;
  out := out || pg_temp.chk('reaproveita a utente pelo telefone', '1', n::text);
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
