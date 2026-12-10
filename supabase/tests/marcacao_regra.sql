-- Teste: quem pode marcar pela app (regra por clínica). Tudo é revertido no fim.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_a uuid := gen_random_uuid(); u_b uuid := gen_random_uuid();
  u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); u3 uuid := gen_random_uuid(); u_dona2 uuid := gen_random_uuid();
  c uuid; c2 uuid; m_dona uuid; m_a uuid; m_b uuid; m_dona2 uuid; s uuid;
  ut1 uuid; ut2 uuid; ut3 uuid; va timestamptz; vb timestamptz; j jsonb; t text; out text := '';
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
  -- Corre a instrução com a sessão indicada: 'ok' ou a mensagem de erro.
  create function pg_temp.erro(p_user uuid, p_sql text) returns text language plpgsql as $f$
  begin
    perform pg_temp.como(p_user);
    begin execute p_sql;
    exception when others then execute 'reset role'; return sqlerrm; end;
    execute 'reset role';
    return 'ok';
  end $f$;
  create function pg_temp.pagina(p_user uuid) returns jsonb language plpgsql as $f$
  declare j jsonb;
  begin perform pg_temp.como(p_user); j := public.pagina_marcacao('teste-regra'); execute 'reset role'; return j; end $f$;
  -- Resumo da página: nomes dos profissionais | regra | bloqueio.
  create function pg_temp.resumo(j jsonb) returns text language sql as $f$
    select coalesce((select string_agg(x->>'nome', ',' order by x->>'nome') from jsonb_array_elements(j->'profissionais') x), '-')
      || '|' || coalesce(j->>'regra', '-') || '|' || coalesce(j->>'bloqueio', '-')
  $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;

  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-regra-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_a, 'a'), (u_b, 'b'), (u1, 'u1'), (u2, 'u2'), (u3, 'u3'), (u_dona2, 'dona2')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-regra-clinica', 'Dona', 'administrativo');
  m_a := public.convidar_membro(c, 'teste-regra-a@vivara.invalid', 'Dr. A', 'medico');
  m_b := public.convidar_membro(c, 'teste-regra-b@vivara.invalid', 'Dr. B', 'medico');
  execute 'reset role';
  perform pg_temp.como(u_dona2);
  c2 := public.criar_espaco('clinica', 'teste-regra-outra', 'Dona 2', 'administrativo');
  execute 'reset role';
  select id into m_dona from public.membros where espaco_id = c and papel_admin = 'dona';
  select id into m_dona2 from public.membros where espaco_id = c2;
  insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim)
    select c, m, d, '09:00', '12:00' from unnest(array[m_a, m_b]) m, generate_series(1, 7) d;
  insert into public.servicos (espaco_id, nome, preco, duracao_min, iva_taxa, iva_isencao, online)
    values (c, 'Consulta', 60, 30, 0, 'Isento', true) returning id into s;
  update public.espacos set slug = 'teste-regra', marcacao_online = true where id = c;
  update public.membros set marcacao_online = true where id in (m_a, m_b);
  -- Utentes criados pela administração (ninguém os segue). U2 é seguido pelo Dr. A. U3 é de outra clínica.
  insert into public.utentes (espaco_id, nome, criado_por) values (c, 'U1', m_dona) returning id into ut1;
  insert into public.utentes (espaco_id, nome, criado_por) values (c, 'U2', m_dona) returning id into ut2;
  insert into public.utentes (espaco_id, nome, criado_por) values (c2, 'U3', m_dona2) returning id into ut3;
  insert into public.seguimentos (utente_id, membro_id, origem) values (ut2, m_a, 'manual');
  insert into public.utente_contas (utente_id, user_id) values (ut1, u1), (ut2, u2), (ut3, u3);
  perform pg_temp.como(u1);
  select min(x) into va from public.vagas_online('teste-regra', s, m_a, current_date, current_date + 10) x;
  select min(x) into vb from public.vagas_online('teste-regra', s, m_b, current_date, current_date + 10) x;
  execute 'reset role';

  -- Configuração: só a administração; valores fora da lista recusados.
  out := out || pg_temp.chk('médico não muda a regra', 'sem efeito', case when pg_temp.erro(u_a,
    format('update public.espacos set marcacao_regra = %L where id = %L', 'meu_medico', c)) = 'ok'
    and (select marcacao_regra from public.espacos where id = c) = 'qualquer' then 'sem efeito' else 'mudou' end);
  out := out || pg_temp.chk('valor inválido recusado', 'recusado', case when pg_temp.erro(u_dona,
    format('update public.espacos set marcacao_regra = %L where id = %L', 'todos', c)) = 'ok' then 'aceite' else 'recusado' end);

  -- Página pública e sessões sem ligação à clínica: sem alterações.
  out := out || pg_temp.chk('sem sessão: todos, sem regra', 'Dr. A,Dr. B|-|-', pg_temp.resumo(pg_temp.pagina(null)));
  out := out || pg_temp.chk('utente de outra clínica: todos, sem regra', 'Dr. A,Dr. B|-|-', pg_temp.resumo(pg_temp.pagina(u3)));
  out := out || pg_temp.chk('utente de outra clínica não marca', 'A sua conta não está ligada a esta clínica',
    pg_temp.erro(u3, format('select public.marcar_app(%L, %L, %L, %L, null)', 'teste-regra', s, m_a, va)));

  -- Regra «qualquer» (por omissão).
  out := out || pg_temp.chk('qualquer: U1 vê todos', 'Dr. A,Dr. B|qualquer|-', pg_temp.resumo(pg_temp.pagina(u1)));
  out := out || pg_temp.chk('qualquer: U1 marca com B', 'ok',
    pg_temp.erro(u1, format('select public.marcar_app(%L, %L, %L, %L, null)', 'teste-regra', s, m_b, vb)));

  -- Regra «meu_medico».
  update public.espacos set marcacao_regra = 'meu_medico' where id = c;
  out := out || pg_temp.chk('meu_medico: U1 sem médico bloqueado', '-|meu_medico|sem_medico', pg_temp.resumo(pg_temp.pagina(u1)));
  out := out || pg_temp.chk('meu_medico: U1 não marca', 'Para a primeira consulta, contacte a clínica.',
    pg_temp.erro(u1, format('select public.marcar_app(%L, %L, %L, %L, null)', 'teste-regra', s, m_a, va)));
  out := out || pg_temp.chk('meu_medico: U2 só vê o Dr. A', 'Dr. A|meu_medico|-', pg_temp.resumo(pg_temp.pagina(u2)));
  out := out || pg_temp.chk('meu_medico: U2 não marca com B', 'Só pode marcar com o seu médico',
    pg_temp.erro(u2, format('select public.marcar_app(%L, %L, %L, %L, null)', 'teste-regra', s, m_b, vb + interval '1 day')));
  out := out || pg_temp.chk('meu_medico: U2 marca com A', 'ok',
    pg_temp.erro(u2, format('select public.marcar_app(%L, %L, %L, %L, null)', 'teste-regra', s, m_a, va)));
  out := out || pg_temp.chk('sem sessão continua a ver todos', 'Dr. A,Dr. B|-|-', pg_temp.resumo(pg_temp.pagina(null)));
  perform pg_temp.como(u_dona); j := public.marcacao_app_utente(ut1); execute 'reset role';
  out := out || pg_temp.chk('portal: U1 não pode marcar (sem médico)', 'false/sem_medico', (j->>'pode') || '/' || (j->>'motivo'));
  perform pg_temp.como(u_dona); j := public.marcacao_app_utente(ut2); execute 'reset role';
  out := out || pg_temp.chk('portal: U2 pode marcar', 'true/-', (j->>'pode') || '/' || coalesce(j->>'motivo', '-'));
  out := out || pg_temp.chk('portal: outra clínica não vê', 'Sem acesso',
    pg_temp.erro(u_dona2, format('select public.marcacao_app_utente(%L)', ut1)));

  -- Regra «primeira_livre»: U1 ainda sem consultas → qualquer; depois só com quem o segue.
  update public.espacos set marcacao_regra = 'primeira_livre' where id = c;
  delete from public.marcacoes_online where utente_id = ut1;
  out := out || pg_temp.chk('primeira_livre: 1.ª consulta com todos', 'Dr. A,Dr. B|primeira_livre|-', pg_temp.resumo(pg_temp.pagina(u1)));
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por)
    values (c, ut1, m_b, ((current_date + 20) + time '10:00') at time zone 'Europe/Lisbon', 30, m_dona);
  out := out || pg_temp.chk('primeira_livre: depois só o Dr. B', 'Dr. B|primeira_livre|-', pg_temp.resumo(pg_temp.pagina(u1)));
  out := out || pg_temp.chk('primeira_livre: depois não marca com A', 'Só pode marcar com o seu médico',
    pg_temp.erro(u1, format('select public.marcar_app(%L, %L, %L, %L, null)', 'teste-regra', s, m_a, va + interval '2 days')));
  delete from public.seguimentos where utente_id = ut1;
  out := out || pg_temp.chk('primeira_livre: com consulta e sem médico', '-|primeira_livre|sem_medico', pg_temp.resumo(pg_temp.pagina(u1)));
  out := out || pg_temp.chk('primeira_livre: com consulta e sem médico não marca', 'Para a primeira consulta, contacte a clínica.',
    pg_temp.erro(u1, format('select public.marcar_app(%L, %L, %L, %L, null)', 'teste-regra', s, m_b, vb + interval '2 days')));
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
