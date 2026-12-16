-- Teste da partilha dos dados da Whoop com quem segue a ficha.
-- Termina sempre com um erro que lista os resultados: tudo é revertido e nada fica na base de dados.
do $do$
declare
  u_med uuid := gen_random_uuid(); u_pac uuid := gen_random_uuid(); u_outro uuid := gen_random_uuid();
  u_adm uuid := gen_random_uuid();
  c uuid; m_med uuid; ut uuid; tok uuid; out text := '';
  texto text := 'Autoriza Dra. Teste a ver os dados da sua Whoop (recuperação, HRV, FC em repouso, SpO2, temperatura, sono, strain e treinos)? Pode deixar de partilhar a qualquer momento.';
begin
  create function pg_temp.como(p_user uuid) returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end $f$;
  create function pg_temp.sistema() returns void language plpgsql as $f$
  begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $f$;
  create function pg_temp.tentar(p_user uuid, p_sql text) returns text language plpgsql as $f$
  declare n int;
  begin
    perform pg_temp.como(p_user);
    begin execute p_sql; get diagnostics n = row_count;
    exception when others then perform pg_temp.sistema(); return 'bloqueado'; end;
    perform pg_temp.sistema();
    return case when n = 0 then 'sem_efeito' else 'ok' end;
  end $f$;
  create function pg_temp.valor(p_user uuid, p_sql text) returns text language plpgsql as $f$
  declare v text;
  begin
    perform pg_temp.como(p_user);
    begin execute p_sql into v; exception when others then perform pg_temp.sistema(); return 'erro'; end;
    perform pg_temp.sistema(); return v;
  end $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;

  insert into auth.users (id, email, aud, role, created_at)
  select x.id, 'teste-whoop-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated', now() - interval '30 days'
  from (values (u_med, 'medico'), (u_pac, 'utente'), (u_outro, 'outro'), (u_adm, 'adm')) as x(id, n);
  perform pg_temp.como(u_med);
  c := public.criar_espaco('individual', 'Consultório Teste', 'Dra. Teste', 'medico');
  perform pg_temp.sistema();
  select id into m_med from public.membros where espaco_id = c;
  insert into public.membros (espaco_id, user_id, nome_exibicao, funcao) values (c, u_adm, 'Receção', 'administrativo');
  ut := gen_random_uuid();
  perform pg_temp.tentar(u_med, format('insert into public.utentes (id, espaco_id, nome, criado_por) values (%L,%L,%L,%L)', ut, c, 'Joana', m_med));

  -- Antes da app: o médico vê «sem_app».
  out := out || pg_temp.chk('sem app ligada', 'sem_app', pg_temp.valor(u_med, format('select public.whoop_da_ficha(%L)->>''estado''', ut)));

  insert into public.convites_app (convidante_id, utente_id) values (u_med, ut) returning token into tok;
  perform pg_temp.valor(u_pac, format('select public.aceitar_convite_app(%L)', tok));

  -- Dados da Whoop na conta (escritos pelo servidor).
  insert into public.app_whoop_ligacoes (user_id, tokens_cifrados, sincronizada_em) values (u_pac, 'v1.x.y.z', now());
  insert into public.app_whoop_registos (user_id, tipo, whoop_id, inicio, dados) values
    (u_pac, 'recovery', 'r1', now() - interval '2 days', '{"id":"r1","recovery":70,"hrv":55,"rhr":52}'),
    (u_pac, 'recovery', 'r2', now() - interval '1 day', '{"id":"r2","recovery":40,"hrv":48,"rhr":55}'),
    (u_pac, 'recovery', 'r0', now() - interval '200 days', '{"id":"r0","recovery":60}');

  -- Ainda sem partilha.
  out := out || pg_temp.chk('app ligada, sem partilha', 'sem_partilha', pg_temp.valor(u_med, format('select public.whoop_da_ficha(%L)->>''estado''', ut)));
  out := out || pg_temp.chk('app vê a ficha para partilhar', 'Dra. Teste|false', pg_temp.valor(u_pac, 'select profissionais || ''|'' || partilhada from public.partilhas_whoop_app()'));
  out := out || pg_temp.chk('médico não lê os registos diretamente', '0', pg_temp.valor(u_med, format('select count(*) from public.app_whoop_registos where user_id = %L', u_pac)));

  -- Partilhar exige o texto aceite e uma ficha ligada à conta.
  out := out || pg_temp.chk('partilhar sem texto', 'texto_em_falta', pg_temp.valor(u_pac, format('select public.definir_partilha_whoop(%L, true, null)', ut)));
  out := out || pg_temp.chk('outra conta não partilha esta ficha', 'nao_ligada', pg_temp.valor(u_outro, format('select public.definir_partilha_whoop(%L, true, %L)', ut, texto)));
  out := out || pg_temp.chk('utente partilha', 'ok', pg_temp.valor(u_pac, format('select public.definir_partilha_whoop(%L, true, %L)', ut, texto)));
  out := out || pg_temp.chk('texto aceite guardado', texto, (select texto_aceite from public.partilhas_whoop where utente_id = ut));
  out := out || pg_temp.chk('não se escreve a partilha à mão', 'bloqueado', pg_temp.tentar(u_med, format('update public.partilhas_whoop set ativa = true where utente_id = %L', ut)));

  -- Com partilha: quem segue vê os últimos 90 dias; os outros não.
  out := out || pg_temp.chk('médico vê os dados', 'ok', pg_temp.valor(u_med, format('select public.whoop_da_ficha(%L)->>''estado''', ut)));
  out := out || pg_temp.chk('só os últimos 90 dias', '2', pg_temp.valor(u_med, format('select jsonb_array_length(public.whoop_da_ficha(%L)->''registos'')', ut)));
  out := out || pg_temp.chk('com 365 dias vê também o antigo', '3', pg_temp.valor(u_med, format('select jsonb_array_length(public.whoop_da_ficha(%L, 365)->''registos'')', ut)));
  out := out || pg_temp.chk('administrativo não vê', 'sem_permissao', pg_temp.valor(u_adm, format('select public.whoop_da_ficha(%L)->>''estado''', ut)));
  out := out || pg_temp.chk('estranho não vê', 'sem_permissao', pg_temp.valor(u_outro, format('select public.whoop_da_ficha(%L)->>''estado''', ut)));

  -- Deixar de partilhar: o médico deixa de ver; o histórico guarda as duas decisões.
  out := out || pg_temp.chk('utente deixa de partilhar', 'ok', pg_temp.valor(u_pac, format('select public.definir_partilha_whoop(%L, false)', ut)));
  out := out || pg_temp.chk('médico deixa de ver', 'sem_partilha', pg_temp.valor(u_med, format('select public.whoop_da_ficha(%L)->>''estado''', ut)));
  out := out || pg_temp.chk('histórico com 2 decisões', '2', pg_temp.valor(u_pac, 'select count(*) from public.partilhas_whoop_registo'));

  -- Partilhado mas a Whoop desligada (histórico apagado): «sem_dados».
  perform pg_temp.valor(u_pac, format('select public.definir_partilha_whoop(%L, true, %L)', ut, texto));
  delete from public.app_whoop_registos where user_id = u_pac;
  delete from public.app_whoop_ligacoes where user_id = u_pac;
  out := out || pg_temp.chk('partilhado sem dados', 'sem_dados|false', pg_temp.valor(u_med, format('select (public.whoop_da_ficha(%L)->>''estado'') || ''|'' || (public.whoop_da_ficha(%L)->>''ligada'')', ut, ut)));

  raise exception E'RESULTADOS\n%', out;
end $do$;
