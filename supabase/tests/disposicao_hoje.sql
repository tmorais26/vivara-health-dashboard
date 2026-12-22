-- Teste da disposição do «Hoje»: cada membro lê e altera só a sua linha. Tudo é revertido.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid();
  c uuid; m_dona uuid; m_medico uuid; out text := '';
begin
  create function pg_temp.como(p_user uuid) returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end $f$;
  create function pg_temp.tentar(p_user uuid, p_sql text) returns text language plpgsql as $f$
  begin
    perform pg_temp.como(p_user);
    begin execute p_sql;
    exception when others then execute 'reset role'; return 'bloqueado'; end;
    execute 'reset role';
    return 'ok';
  end $f$;
  create function pg_temp.contar(p_user uuid, p_sql text) returns text language plpgsql as $f$
  declare n int;
  begin
    perform pg_temp.como(p_user);
    execute p_sql into n;
    execute 'reset role';
    return n::text;
  end $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;
  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-disp-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_medico, 'medico')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-disp-clinica', 'Dona', 'medico');
  m_medico := public.convidar_membro(c, 'teste-disp-medico@vivara.invalid', 'Dr. Teste', 'medico');
  execute 'reset role';
  select id into m_dona from public.membros where espaco_id = c and user_id = u_dona;
  update public.membros set user_id = u_medico, estado = 'ativo' where id = m_medico;

  out := out || pg_temp.chk('cria a sua disposição', 'ok', pg_temp.tentar(u_medico,
    format($s$insert into public.disposicao_hoje (membro_id, layout, nota) values (%L, '{"esquerda":["hoje"]}', 'ligar à farmácia')$s$, m_medico)));
  out := out || pg_temp.chk('não cria a de outro membro', 'bloqueado', pg_temp.tentar(u_medico,
    format($s$insert into public.disposicao_hoje (membro_id) values (%L)$s$, m_dona)));
  out := out || pg_temp.chk('lê a sua', '1', pg_temp.contar(u_medico, 'select count(*) from public.disposicao_hoje'));
  out := out || pg_temp.chk('a dona não vê a do médico', '0', pg_temp.contar(u_dona, 'select count(*) from public.disposicao_hoje'));
  perform pg_temp.tentar(u_dona, format($s$update public.disposicao_hoje set nota = 'x' where membro_id = %L$s$, m_medico));
  out := out || pg_temp.chk('a dona não altera a do médico', 'ligar à farmácia',
    (select nota from public.disposicao_hoje where membro_id = m_medico));
  out := out || pg_temp.chk('altera a sua', 'ok', pg_temp.tentar(u_medico,
    format($s$update public.disposicao_hoje set nota = 'nova' where membro_id = %L$s$, m_medico)));
  out := out || pg_temp.chk('não passa a linha para outro membro', 'bloqueado', pg_temp.tentar(u_medico,
    format($s$update public.disposicao_hoje set membro_id = %L where membro_id = %L$s$, m_dona, m_medico)));
  out := out || pg_temp.chk('nota com mais de 4000 caracteres recusada', 'bloqueado', pg_temp.tentar(u_medico,
    format($s$update public.disposicao_hoje set nota = repeat('a', 4001) where membro_id = %L$s$, m_medico)));
  out := out || pg_temp.chk('layout tem de ser objeto', 'bloqueado', pg_temp.tentar(u_medico,
    format($s$update public.disposicao_hoje set layout = '[1]' where membro_id = %L$s$, m_medico)));
  out := out || pg_temp.chk('não apaga', 'bloqueado', pg_temp.tentar(u_medico,
    format($s$delete from public.disposicao_hoje where membro_id = %L$s$, m_medico)));
  raise exception E'RESULTADOS\n%', out;
end $do$;
