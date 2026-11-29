-- Teste da faturação (serviços, pagamentos, indicadores) e do link de videoconsulta.
-- Termina sempre com um erro que lista os resultados: tudo é revertido e nada fica na base de dados.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_med uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid();
  c uuid; m_med uuid; m_adm uuid; ut uuid; con uuid; pag uuid; serv uuid; out text := '';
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

  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-fat-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_med, 'medico'), (u_adm, 'adm')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-fat-clinica', 'Dona', 'medico');
  m_med := public.convidar_membro(c, 'teste-fat-medico@vivara.invalid', 'Dr. Teste', 'medico');
  m_adm := public.convidar_membro(c, 'teste-fat-adm@vivara.invalid', 'Administrativa', 'administrativo');
  perform pg_temp.sistema();

  serv := gen_random_uuid();
  out := out || pg_temp.chk('dona cria serviço', 'ok', pg_temp.tentar(u_dona, format('insert into public.servicos (id, espaco_id, nome, preco, iva_isencao) values (%L,%L,%L,60,%L)', serv, c, 'Consulta', 'M07')));
  out := out || pg_temp.chk('médico não cria serviço', 'bloqueado', pg_temp.tentar(u_med, format('insert into public.servicos (espaco_id, nome, preco, iva_isencao) values (%L,%L,10,%L)', c, 'X', 'M07')));
  out := out || pg_temp.chk('médico vê os serviços (para marcar)', '1', pg_temp.valor(u_med, format('select count(*) from public.servicos where espaco_id = %L', c)));
  out := out || pg_temp.chk('serviço sem IVA nem isenção é recusado', 'bloqueado', pg_temp.tentar(u_dona, format('insert into public.servicos (espaco_id, nome, preco) values (%L,%L,10)', c, 'Y')));

  ut := gen_random_uuid(); con := gen_random_uuid();
  perform pg_temp.tentar(u_med, format('insert into public.utentes (id, espaco_id, nome, criado_por) values (%L,%L,%L,%L)', ut, c, 'Utente', m_med));
  perform pg_temp.tentar(u_med, format('insert into public.consultas (id, espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, servico_id, valor, estado) values (%L,%L,%L,%L,now() - interval %L,30,%L,%L,60,%L)', con, c, ut, m_med, '1 day', m_med, serv, 'realizada'));

  pag := gen_random_uuid();
  out := out || pg_temp.chk('administrativa regista pagamento', 'ok', pg_temp.tentar(u_adm, format('insert into public.pagamentos (id, espaco_id, utente_id, consulta_id, registado_por, valor, metodo, fatura_ref) values (%L,%L,%L,%L,%L,60,%L,%L) returning id', pag, c, ut, con, m_adm, 'mbway', 'FT 2026/1')));
  out := out || pg_temp.chk('médico não vê pagamentos', '0', pg_temp.valor(u_med, format('select count(*) from public.pagamentos where espaco_id = %L', c)));
  out := out || pg_temp.chk('médico não regista pagamentos', 'bloqueado', pg_temp.tentar(u_med, format('insert into public.pagamentos (espaco_id, utente_id, registado_por, valor, metodo) values (%L,%L,%L,10,%L)', c, ut, m_med, 'numerario')));
  out := out || pg_temp.chk('dona vê pagamentos', '1', pg_temp.valor(u_dona, format('select count(*) from public.pagamentos where espaco_id = %L', c)));
  out := out || pg_temp.chk('não se muda o valor de um pagamento', 'bloqueado', pg_temp.tentar(u_adm, format('update public.pagamentos set valor = 1 where id = %L', pag)));
  out := out || pg_temp.chk('não se apaga um pagamento', 'sem_efeito', pg_temp.tentar(u_adm, format('delete from public.pagamentos where id = %L', pag)));
  out := out || pg_temp.chk('indicadores: recebido', '60.00', pg_temp.valor(u_dona, format('select public.resumo_faturacao(%L, current_date - 30, current_date)->>%L', c, 'recebido')));
  out := out || pg_temp.chk('indicadores: nada por receber', '0.00', pg_temp.valor(u_adm, format('select public.resumo_faturacao(%L, current_date - 30, current_date)->>%L', c, 'por_receber')));
  out := out || pg_temp.chk('médico não vê indicadores', 'erro', pg_temp.valor(u_med, format('select public.resumo_faturacao(%L, current_date - 30, current_date)', c)));
  out := out || pg_temp.chk('anular com motivo', 'ok', pg_temp.tentar(u_adm, format('update public.pagamentos set estado = %L, anulado_motivo = %L where id = %L', 'anulado', 'engano', pag)));
  out := out || pg_temp.chk('anulado: volta a estar por receber', '60.00', pg_temp.valor(u_dona, format('select public.resumo_faturacao(%L, current_date - 30, current_date)->>%L', c, 'por_receber')));
  out := out || pg_temp.chk('anulado não volta a válido', 'bloqueado', pg_temp.tentar(u_adm, format('update public.pagamentos set estado = %L where id = %L', 'valido', pag)));

  out := out || pg_temp.chk('médico guarda o seu link de vídeo', 'ok', pg_temp.tentar(u_med, format('select public.definir_video_padrao(%L, %L)', c, 'https://meet.google.com/abc-defg-hij')));
  out := out || pg_temp.chk('link sem https é recusado', 'bloqueado', pg_temp.tentar(u_med, format('select public.definir_video_padrao(%L, %L)', c, 'meet.google.com/x')));

  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
