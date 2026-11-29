-- Teste da confirmação de presença (ligação do email) e da lista de espera.
-- Termina sempre com um erro que lista os resultados: tudo é revertido e nada fica na base de dados.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid();
  c uuid; m_medico uuid; m_admin uuid; ut uuid; con uuid; ped uuid; req uuid; tok uuid; ut2 uuid; j jsonb; n int; out text := '';
begin
  create function pg_temp.como(p_user uuid) returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end $f$;
  create function pg_temp.contar(p_user uuid, p_sql text) returns text language plpgsql as $f$
  declare n int;
  begin perform pg_temp.como(p_user); execute p_sql into n; execute 'reset role'; return n::text; end $f$;
  create function pg_temp.tentar(p_user uuid, p_sql text) returns text language plpgsql as $f$
  declare n int;
  begin
    perform pg_temp.como(p_user);
    begin execute p_sql; get diagnostics n = row_count;
    exception when others then execute 'reset role'; return 'bloqueado'; end;
    execute 'reset role';
    return case when n = 0 then 'sem_efeito' else 'ok' end;
  end $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;

  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-conf-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_medico, 'medico'), (u_admin, 'admin')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-conf-clinica', 'Dona', 'administrativo');
  m_medico := public.convidar_membro(c, 'teste-conf-medico@vivara.invalid', 'Dr. Teste', 'medico');
  m_admin := public.convidar_membro(c, 'teste-conf-admin@vivara.invalid', 'Administrativa', 'administrativo');
  execute 'reset role';

  ut := gen_random_uuid();
  perform pg_temp.tentar(u_medico, format('insert into public.utentes (id, espaco_id, nome, email, criado_por) values (%L,%L,%L,%L,%L)', ut, c, 'Joana Teste', 'joana@example.com', m_medico));

  con := gen_random_uuid();
  perform pg_temp.tentar(u_medico, format('insert into public.consultas (id, espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, motivo) values (%L,%L,%L,%L,now() + interval %L,30,%L,%L)', con, c, ut, m_medico, '1 day', m_medico, 'Dor torácica'));
  select confirmacao_token into tok from public.consultas where id = con;

  -- Visitante sem sessão (anon), só com a ligação.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
  j := public.consulta_por_token(tok);
  execute 'reset role';
  out := out || pg_temp.chk('anon vê o primeiro nome', 'Joana', j->>'utente');
  out := out || pg_temp.chk('anon não vê o motivo', 'false', (j ? 'motivo')::text);
  out := out || pg_temp.chk('token errado: nada', 'null', coalesce(public.consulta_por_token(gen_random_uuid())::text, 'null'));

  perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
  j := public.responder_confirmacao(tok, true);
  execute 'reset role';
  out := out || pg_temp.chk('utente confirma', 'confirmada', j->>'confirmacao');
  perform pg_temp.tentar(u_medico, format('update public.consultas set inicio = inicio + interval %L where id = %L', '1 hour', con));
  select confirmacao into j from (select to_jsonb(confirmacao) confirmacao from public.consultas where id = con) x;
  out := out || pg_temp.chk('mudou de hora: volta a pendente', '"pendente"', j::text);

  ut2 := gen_random_uuid();
  perform pg_temp.tentar(u_admin, format('insert into public.utentes (id, espaco_id, nome, criado_por) values (%L,%L,%L,%L)', ut2, c, 'Rui Espera', m_admin));
  out := out || pg_temp.chk('administrativa põe na lista de espera', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.lista_espera (espaco_id, utente_id, profissional_id, criado_por, nota) values (%L,%L,%L,%L,%L)', c, ut2, m_medico, m_admin, 'manhãs')));
  out := out || pg_temp.chk('lista não se apaga', 'sem_efeito', pg_temp.tentar(u_admin,
    format('delete from public.lista_espera where utente_id = %L', ut2)));

  perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
  j := public.responder_confirmacao(tok, false);
  execute 'reset role';
  out := out || pg_temp.chk('não pode ir: consulta cancelada', 'cancelada', j->>'estado');
  select count(*) into n from public.notificacoes where tipo = 'consulta_desmarcada' and ref_id = con;
  out := out || pg_temp.chk('avisa médico, dona e administrativa', '3', n::text);
  select count(*) into n from public.notificacoes where tipo = 'consulta_desmarcada' and ref_id = con and (detalhe->>'espera')::int = 1;
  out := out || pg_temp.chk('aviso diz que há 1 em espera', '3', n::text);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
  j := public.responder_confirmacao(tok, true);
  execute 'reset role';
  out := out || pg_temp.chk('depois de cancelada não volta atrás', 'cancelada', j->>'estado');

  perform pg_temp.tentar(u_admin, format('insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por) values (%L,%L,%L,now() + interval %L,30,%L)', c, ut2, m_medico, '1 day', m_admin));
  out := out || pg_temp.chk('marcar consulta tira da lista', 'marcado',
    (select estado from public.lista_espera where utente_id = ut2));

  begin
    perform public.responder_confirmacao(gen_random_uuid(), true);
    out := out || pg_temp.chk('ligação inválida recusada', 'erro', 'ok');
  exception when others then
    out := out || pg_temp.chk('ligação inválida recusada', 'erro', 'erro');
  end;

  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
