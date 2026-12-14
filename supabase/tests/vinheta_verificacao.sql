-- Teste: assinatura/vinheta (só o próprio), PDF guardado dos documentos e verificação pública.
-- Termina sempre com um erro que lista os resultados: tudo é revertido.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_med uuid := gen_random_uuid(); u_outro uuid := gen_random_uuid();
  u_adm uuid := gen_random_uuid();
  c uuid; m_med uuid; m_outro uuid; m_adm uuid; ut uuid; doc uuid := gen_random_uuid(); tok uuid := gen_random_uuid();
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
  create function pg_temp.verificar(p_user uuid, p_tok uuid) returns jsonb language plpgsql as $f$
  declare j jsonb;
  begin perform pg_temp.como(p_user); j := public.verificar_documento(p_tok); execute 'reset role'; return j; end $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;

  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-vin-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_med, 'med'), (u_outro, 'outro'), (u_adm, 'adm')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-vin-clinica', 'Dona', 'administrativo');
  m_med := public.convidar_membro(c, 'teste-vin-med@vivara.invalid', 'Dra. Ana', 'medico');
  m_outro := public.convidar_membro(c, 'teste-vin-outro@vivara.invalid', 'Dr. Outro', 'medico');
  m_adm := public.convidar_membro(c, 'teste-vin-adm@vivara.invalid', 'Receção', 'administrativo');
  execute 'reset role';
  update public.membros set user_id = x.u, estado = 'ativo'
  from (values (m_med, u_med), (m_outro, u_outro), (m_adm, u_adm)) as x(m, u) where id = x.m;

  ut := gen_random_uuid();
  perform pg_temp.tentar(u_med, format('insert into public.utentes (id, espaco_id, nome, criado_por) values (%L,%L,%L,%L)',
    ut, c, 'Maria José da Silva', m_med));

  -- 1) Identidade profissional
  out := out || pg_temp.chk('médico guarda a sua assinatura', 'ok', pg_temp.tentar(u_med,
    format('insert into public.identidade_profissional (user_id, assinatura_path) values (%L, %L)', u_med, u_med || '/assinatura.png')));
  out := out || pg_temp.chk('caminho fora da própria pasta é recusado', 'bloqueado', pg_temp.tentar(u_outro,
    format('insert into public.identidade_profissional (user_id, assinatura_path) values (%L, %L)', u_outro, u_med || '/assinatura.png')));
  out := out || pg_temp.chk('outro médico não vê a assinatura', '0',
    pg_temp.contar(u_outro, format('select count(*) from public.identidade_profissional where user_id = %L', u_med)));
  out := out || pg_temp.chk('imagem na própria pasta: pode enviar', 'ok', pg_temp.tentar(u_med,
    format('insert into storage.objects (bucket_id, name, owner) values (%L, %L, %L)', 'identidade-profissional', u_med || '/assinatura.png', u_med)));
  out := out || pg_temp.chk('imagem na pasta de outro: recusado', 'bloqueado', pg_temp.tentar(u_outro,
    format('insert into storage.objects (bucket_id, name, owner) values (%L, %L, %L)', 'identidade-profissional', u_med || '/vinheta.png', u_outro)));
  out := out || pg_temp.chk('outro médico não lê a imagem', '0',
    pg_temp.contar(u_outro, format('select count(*) from storage.objects where bucket_id = %L and name = %L', 'identidade-profissional', u_med || '/assinatura.png')));

  -- 2) PDF do documento
  caminho := c || '/' || ut || '/' || doc || '.pdf';
  out := out || pg_temp.chk('médico que segue envia o PDF', 'ok', pg_temp.tentar(u_med,
    format('insert into storage.objects (bucket_id, name, owner) values (%L, %L, %L)', 'documentos-emitidos', caminho, u_med)));
  out := out || pg_temp.chk('médico que não segue não envia PDF', 'bloqueado', pg_temp.tentar(u_outro,
    format('insert into storage.objects (bucket_id, name, owner) values (%L, %L, %L)', 'documentos-emitidos', c || '/' || ut || '/' || gen_random_uuid() || '.pdf', u_outro)));
  out := out || pg_temp.chk('documento com PDF de outra pasta é recusado', 'bloqueado', pg_temp.tentar(u_med,
    format('insert into public.documentos_emitidos (id, espaco_id, utente_id, autor_id, tipo, titulo, corpo, pdf_path, pdf_sha256) values (%L,%L,%L,%L,%L,%L,%L,%L,%L)',
      gen_random_uuid(), c, ut, m_med, 'atestado', 'Atestado', 'x', caminho, repeat('a', 64))));
  out := out || pg_temp.chk('documento com PDF sem hash é recusado', 'bloqueado', pg_temp.tentar(u_med,
    format('insert into public.documentos_emitidos (id, espaco_id, utente_id, autor_id, tipo, titulo, corpo, pdf_path) values (%L,%L,%L,%L,%L,%L,%L,%L)',
      doc, c, ut, m_med, 'atestado', 'Atestado', 'x', caminho)));
  out := out || pg_temp.chk('médico emite documento com PDF e código', 'ok', pg_temp.tentar(u_med,
    format('insert into public.documentos_emitidos (id, espaco_id, utente_id, autor_id, tipo, titulo, corpo, cabecalho, pdf_path, pdf_sha256, verificacao_token) values (%L,%L,%L,%L,%L,%L,%L,%L,%L,%L,%L) returning id',
      doc, c, ut, m_med, 'atestado', 'Atestado médico', 'Texto clínico confidencial',
      '{"nome":"Dra. Ana","funcao":"Medicina Geral","cedula":"12345","espaco":"Clínica Teste"}', caminho, repeat('b', 64), tok)));
  out := out || pg_temp.chk('quem emitiu lê o PDF', '1',
    pg_temp.contar(u_med, format('select count(*) from storage.objects where bucket_id = %L and name = %L', 'documentos-emitidos', caminho)));
  out := out || pg_temp.chk('médico que não segue não lê o PDF', '0',
    pg_temp.contar(u_outro, format('select count(*) from storage.objects where bucket_id = %L and name = %L', 'documentos-emitidos', caminho)));
  out := out || pg_temp.chk('administrativa não lê o PDF de um atestado', '0',
    pg_temp.contar(u_adm, format('select count(*) from storage.objects where bucket_id = %L and name = %L', 'documentos-emitidos', caminho)));
  out := out || pg_temp.chk('o PDF não pode ser substituído', 'sem_efeito', pg_temp.tentar(u_med,
    format('update storage.objects set name = name where bucket_id = %L and name = %L', 'documentos-emitidos', caminho)));

  -- 3) Verificação pública
  j := pg_temp.verificar(null, tok);
  out := out || pg_temp.chk('verificação sem sessão encontra o documento', 'Atestado médico', j ->> 'titulo');
  out := out || pg_temp.chk('verificação mostra profissional e cédula', 'Dra. Ana|12345', (j ->> 'profissional') || '|' || (j ->> 'cedula'));
  out := out || pg_temp.chk('verificação mostra só as iniciais do utente', 'M. J. S.', j ->> 'utente_iniciais');
  out := out || pg_temp.chk('verificação devolve o SHA-256', repeat('b', 64), j ->> 'sha256');
  out := out || pg_temp.chk('verificação nunca devolve o texto', 'false', (j ? 'corpo')::text);
  out := out || pg_temp.chk('código desconhecido não devolve nada', 'null', coalesce(pg_temp.verificar(null, gen_random_uuid())::text, 'null'));

  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
