-- Teste do rascunho do diário por IA e da fila «Validações»: desligado por omissão, só a
-- administração liga, só quem segue o utente cria, só o autor vê e decide. Tudo é revertido.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid(); u_medico2 uuid := gen_random_uuid();
  c uuid; m_medico uuid; m_medico2 uuid; ut uuid; r uuid := gen_random_uuid(); r2 uuid := gen_random_uuid();
  dia uuid := gen_random_uuid(); n int; out text := '';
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
  select x.id, 'teste-rasc-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_medico, 'medico'), (u_medico2, 'medico2')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-rasc-clinica', 'Dona', 'administrativo');
  m_medico := public.convidar_membro(c, 'teste-rasc-medico@vivara.invalid', 'Dr. Teste', 'medico');
  m_medico2 := public.convidar_membro(c, 'teste-rasc-medico2@vivara.invalid', 'Dra. Outra', 'medico');
  execute 'reset role';
  ut := gen_random_uuid();
  perform pg_temp.tentar(u_medico, format('insert into public.utentes (id, espaco_id, nome, criado_por) values (%L,%L,%L,%L)', ut, c, 'Joana Teste', m_medico));

  out := out || pg_temp.chk('desligado por omissão: não cria rascunho', 'bloqueado', pg_temp.tentar(u_medico,
    format('insert into public.rascunhos_ia (id, espaco_id, utente_id, autor_id, consentimento_texto) values (%L,%L,%L,%L,%L)', r, c, ut, m_medico, 'ok')));
  out := out || pg_temp.chk('médico não liga a opção', 'bloqueado', pg_temp.tentar(u_medico, format('select public.definir_ia_transcricao(%L, true)', c)));
  out := out || pg_temp.chk('dona liga', 'ok', pg_temp.tentar(u_dona, format('select public.definir_ia_transcricao(%L, true)', c)));
  out := out || pg_temp.chk('médico que segue cria rascunho', 'ok', pg_temp.tentar(u_medico,
    format('insert into public.rascunhos_ia (id, espaco_id, utente_id, autor_id, consentimento_texto) values (%L,%L,%L,%L,%L)', r, c, ut, m_medico, 'ok')));
  out := out || pg_temp.chk('não cria em nome de outro', 'bloqueado', pg_temp.tentar(u_medico2,
    format('insert into public.rascunhos_ia (espaco_id, utente_id, autor_id, consentimento_texto) values (%L,%L,%L,%L)', c, ut, m_medico, 'ok')));
  out := out || pg_temp.chk('médico que não segue não cria', 'bloqueado', pg_temp.tentar(u_medico2,
    format('insert into public.rascunhos_ia (espaco_id, utente_id, autor_id, consentimento_texto) values (%L,%L,%L,%L)', c, ut, m_medico2, 'ok')));
  out := out || pg_temp.chk('não cria já «pendente»', 'bloqueado', pg_temp.tentar(u_medico,
    format('insert into public.rascunhos_ia (espaco_id, utente_id, autor_id, consentimento_texto, estado) values (%L,%L,%L,%L,%L)', c, ut, m_medico, 'ok', 'pendente')));
  out := out || pg_temp.chk('autor não altera o rascunho diretamente', 'bloqueado', pg_temp.tentar(u_medico,
    format('update public.rascunhos_ia set estado = %L where id = %L', 'aprovado', r)));

  -- O servidor preenche o rascunho.
  update public.rascunhos_ia set estado = 'pendente', conteudo = '{"s":"dor","o":"","a":"","p":""}' where id = r;
  out := out || pg_temp.chk('autor vê o seu rascunho', '1', pg_temp.contar(u_medico, 'select count(*) from public.rascunhos_ia'));
  out := out || pg_temp.chk('outro médico não vê', '0', pg_temp.contar(u_medico2, 'select count(*) from public.rascunhos_ia'));
  out := out || pg_temp.chk('dona não vê', '0', pg_temp.contar(u_dona, 'select count(*) from public.rascunhos_ia'));
  out := out || pg_temp.chk('outro não rejeita', 'bloqueado', pg_temp.tentar(u_medico2, format('select public.rejeitar_rascunho_ia(%L)', r)));

  -- Aprovar: a nota guardada pelo médico fica marcada como feita com IA.
  perform pg_temp.tentar(u_medico, format('insert into public.diarios (id, espaco_id, utente_id, autor_id, texto) values (%L,%L,%L,%L,%L)', dia, c, ut, m_medico, 'S: dor'));
  out := out || pg_temp.chk('autor aprova', 'ok', pg_temp.tentar(u_medico, format('select public.aprovar_rascunho_ia(%L, %L)', r, dia)));
  out := out || pg_temp.chk('nota marcada «feita com IA»', 'true', (select gerado_por_ia::text from public.diarios where id = dia));
  out := out || pg_temp.chk('não aprova duas vezes', 'bloqueado', pg_temp.tentar(u_medico, format('select public.aprovar_rascunho_ia(%L, %L)', r, dia)));

  -- Rejeitar apaga o texto proposto.
  perform pg_temp.tentar(u_medico, format('insert into public.rascunhos_ia (id, espaco_id, utente_id, autor_id, consentimento_texto) values (%L,%L,%L,%L,%L)', r2, c, ut, m_medico, 'ok'));
  update public.rascunhos_ia set estado = 'pendente', conteudo = '{"s":"x","o":"","a":"","p":""}' where id = r2;
  out := out || pg_temp.chk('autor rejeita', 'ok', pg_temp.tentar(u_medico, format('select public.rejeitar_rascunho_ia(%L)', r2)));
  out := out || pg_temp.chk('texto proposto apagado', 'true', (select (conteudo is null and estado = 'rejeitado')::text from public.rascunhos_ia where id = r2));
  select count(*) into n from public.auditoria where espaco_id = c and acao in ('rascunho_ia_aprovado', 'rascunho_ia_rejeitado', 'ia_transcricao_ligada');
  out := out || pg_temp.chk('decisões e ligar ficam na auditoria', '3', n::text);

  -- Gravações: só quem segue o utente envia para a pasta dele.
  out := out || pg_temp.chk('quem segue envia gravação', 'ok', pg_temp.tentar(u_medico,
    format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'gravacoes', c || '/' || ut || '/' || r || '.webm')));
  out := out || pg_temp.chk('quem não segue não envia', 'bloqueado', pg_temp.tentar(u_medico2,
    format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'gravacoes', c || '/' || ut || '/' || r2 || '.webm')));
  out := out || pg_temp.chk('ninguém lê gravações no browser', '0', pg_temp.contar(u_medico, $q$select count(*) from storage.objects where bucket_id = 'gravacoes'$q$));
  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
