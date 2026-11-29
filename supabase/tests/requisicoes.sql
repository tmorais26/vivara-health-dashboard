-- Teste das requisições de exames e dos dados administrativos do utente.
-- Termina sempre com um erro que lista os resultados: tudo é revertido e nada fica na base de dados.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid();
  c uuid; m_medico uuid; m_admin uuid; ut uuid; con uuid; ped uuid; req uuid; n int; out text := '';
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
  select x.id, 'teste-req-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_medico, 'medico'), (u_admin, 'admin')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-req-clinica', 'Dona', 'administrativo');
  m_medico := public.convidar_membro(c, 'teste-req-medico@vivara.invalid', 'Dr. Teste', 'medico');
  m_admin := public.convidar_membro(c, 'teste-req-admin@vivara.invalid', 'Administrativa', 'administrativo');
  execute 'reset role';

  ut := gen_random_uuid();
  perform pg_temp.tentar(u_medico, format('insert into public.utentes (id, espaco_id, nome, email, criado_por) values (%L,%L,%L,%L,%L)', ut, c, 'Joana Teste', 'joana@example.com', m_medico));

  out := out || pg_temp.chk('NIF com 9 dígitos aceite', 'ok', pg_temp.tentar(u_admin,
    format('update public.utentes set nif = %L, numero_sns = %L, subsistema = %L where id = %L', '123456789', '987654321', 'ADSE', ut)));
  out := out || pg_temp.chk('NIF com letras recusado', 'bloqueado', pg_temp.tentar(u_admin,
    format('update public.utentes set nif = %L where id = %L', '12345678X', ut)));

  req := gen_random_uuid();
  out := out || pg_temp.chk('médico que segue emite requisição', 'ok', pg_temp.tentar(u_medico,
    format('insert into public.requisicoes (id, espaco_id, utente_id, autor_id, entidade, exames) values (%L,%L,%L,%L,%L,%L::jsonb)',
      req, c, ut, m_medico, 'adse', '[{"nome":"Hemograma"},{"nome":"Ecografia abdominal"}]')));
  out := out || pg_temp.chk('cria um exame pedido por exame', '2',
    pg_temp.contar(u_medico, format('select count(*) from public.pedidos_exame where utente_id = %L and estado = %L', ut, 'pendente')));
  select count(*) into n from public.auditoria where acao = 'requisicao_emitida' and alvo = req::text;
  out := out || pg_temp.chk('fica na auditoria', '1', n::text);
  out := out || pg_temp.chk('administrativa não emite', 'bloqueado', pg_temp.tentar(u_admin,
    format('insert into public.requisicoes (espaco_id, utente_id, autor_id, entidade, exames) values (%L,%L,%L,%L,%L::jsonb)',
      c, ut, m_admin, 'particular', '[{"nome":"X"}]')));
  out := out || pg_temp.chk('administrativa não vê requisições', '0',
    pg_temp.contar(u_admin, format('select count(*) from public.requisicoes where utente_id = %L', ut)));
  out := out || pg_temp.chk('dona (não segue) não emite', 'bloqueado', pg_temp.tentar(u_dona,
    format('insert into public.requisicoes (espaco_id, utente_id, autor_id, entidade, exames) values (%L,%L,(public.meu_membro(%L)).id,%L,%L::jsonb)',
      c, ut, c, 'particular', '[{"nome":"X"}]')));
  out := out || pg_temp.chk('sem exames recusado', 'bloqueado', pg_temp.tentar(u_medico,
    format('insert into public.requisicoes (espaco_id, utente_id, autor_id, entidade, exames) values (%L,%L,%L,%L,%L::jsonb)',
      c, ut, m_medico, 'particular', '[]')));
  out := out || pg_temp.chk('entidade inválida recusada', 'bloqueado', pg_temp.tentar(u_medico,
    format('insert into public.requisicoes (espaco_id, utente_id, autor_id, entidade, exames) values (%L,%L,%L,%L,%L::jsonb)',
      c, ut, m_medico, 'sns', '[{"nome":"X"}]')));
  out := out || pg_temp.chk('não se altera', 'sem_efeito', pg_temp.tentar(u_medico,
    format('update public.requisicoes set urgente = true where id = %L', req)));
  out := out || pg_temp.chk('não se apaga', 'sem_efeito', pg_temp.tentar(u_medico,
    format('delete from public.requisicoes where id = %L', req)));

  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
