-- Teste do resumo por IA: desligado por omissão, só a administração liga, só quem segue o utente gera.
-- Termina sempre com um erro que lista os resultados: tudo é revertido.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid();
  c uuid; m_medico uuid; m_admin uuid; ut uuid; n int; out text := '';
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
  select x.id, 'teste-ia-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_medico, 'medico'), (u_admin, 'admin')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-ia-clinica', 'Dona', 'administrativo');
  m_medico := public.convidar_membro(c, 'teste-ia-medico@vivara.invalid', 'Dr. Teste', 'medico');
  m_admin := public.convidar_membro(c, 'teste-ia-admin@vivara.invalid', 'Administrativa', 'administrativo');
  execute 'reset role';
  ut := gen_random_uuid();
  perform pg_temp.tentar(u_medico, format('insert into public.utentes (id, espaco_id, nome, criado_por) values (%L,%L,%L,%L)', ut, c, 'Joana Teste', m_medico));

  out := out || pg_temp.chk('desligado por omissão: médico não gera', 'bloqueado', pg_temp.tentar(u_medico, format('select public.registar_resumo_ia(%L)', ut)));
  out := out || pg_temp.chk('administrativa não liga', 'bloqueado', pg_temp.tentar(u_admin, format('select public.definir_ia_resumo(%L, true)', c)));
  out := out || pg_temp.chk('dona liga', 'ok', pg_temp.tentar(u_dona, format('select public.definir_ia_resumo(%L, true)', c)));
  out := out || pg_temp.chk('médico que segue gera', 'ok', pg_temp.tentar(u_medico, format('select public.registar_resumo_ia(%L)', ut)));
  out := out || pg_temp.chk('dona (não segue) não gera', 'bloqueado', pg_temp.tentar(u_dona, format('select public.registar_resumo_ia(%L)', ut)));
  out := out || pg_temp.chk('administrativa não gera', 'bloqueado', pg_temp.tentar(u_admin, format('select public.registar_resumo_ia(%L)', ut)));
  select count(*) into n from public.auditoria where acao = 'resumo_ia_gerado' and alvo = ut::text;
  out := out || pg_temp.chk('fica na auditoria (1x)', '1', n::text);
  select count(*) into n from public.auditoria where acao = 'ia_resumo_ligado' and espaco_id = c;
  out := out || pg_temp.chk('ligar fica na auditoria', '1', n::text);
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
