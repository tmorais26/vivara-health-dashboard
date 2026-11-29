-- Teste da gestão financeira: conta corrente, caixa, despesas, comissões e relatórios.
-- Termina sempre com um erro que lista os resultados: tudo é revertido.
do $do$
declare
  u_dona uuid := gen_random_uuid(); u_medico uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid(); u_med2 uuid := gen_random_uuid();
  c uuid; m_medico uuid; m_admin uuid; ut uuid; con uuid; n int; m_dona uuid; m_med2 uuid; con2 uuid; cx uuid; f uuid; j jsonb; v text; out text := '';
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
  create function pg_temp.contar(p_user uuid, p_sql text) returns text language plpgsql as $f$
  declare n int;
  begin perform pg_temp.como(p_user); execute p_sql into n; execute 'reset role'; return n::text; end $f$;
  create function pg_temp.chk(t text, esperado text, obtido text) returns text language sql as $f$
    select (case when esperado = obtido then 'OK   ' else 'FALHA' end) || ' | ' || t || ' | esperado=' || esperado || ' obtido=' || coalesce(obtido, 'null') || E'\n'
  $f$;
  insert into auth.users (id, email, aud, role)
  select x.id, 'teste-fin-' || x.n || '@vivara.invalid', 'authenticated', 'authenticated'
  from (values (u_dona, 'dona'), (u_medico, 'medico'), (u_admin, 'admin'), (u_med2, 'med2')) as x(id, n);
  perform pg_temp.como(u_dona);
  c := public.criar_espaco('clinica', 'teste-fin-clinica', 'Dona', 'administrativo');
  m_medico := public.convidar_membro(c, 'teste-fin-medico@vivara.invalid', 'Dr. Teste', 'medico');
  m_admin := public.convidar_membro(c, 'teste-fin-admin@vivara.invalid', 'Administrativa', 'administrativo');
  m_med2 := public.convidar_membro(c, 'teste-fin-med2@vivara.invalid', 'Dra. Dois', 'medico');
  execute 'reset role';
  ut := gen_random_uuid();
  perform pg_temp.tentar(u_medico, format('insert into public.utentes (id, espaco_id, nome, criado_por) values (%L,%L,%L,%L)', ut, c, 'Joana Teste', m_medico));

  select id into m_dona from public.membros where espaco_id = c and user_id = u_dona;
  insert into public.servicos (espaco_id, nome, preco, iva_taxa, iva_isencao) values (c, 'Consulta', 60, 0, 'Isento art. 9.º CIVA');
  con := gen_random_uuid();
  insert into public.consultas (id, espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por, valor, servico_id)
    values (con, c, ut, m_medico, now() - interval '2 hours', 30, m_admin, 60, (select id from public.servicos where espaco_id = c));
  update public.consultas set estado = 'realizada' where id = con;

  -- Conta corrente
  out := out || pg_temp.chk('administrativa regista débito avulso', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.itens_cobranca (espaco_id, utente_id, descricao, valor, criado_por) values (%L,%L,%L,15,%L)', c, ut, 'Relatório', m_admin)));
  out := out || pg_temp.chk('médico não vê débitos', 'bloqueado', pg_temp.tentar(u_medico, format('select public.conta_corrente(%L)', ut)));
  out := out || pg_temp.chk('pagamento parcial', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.pagamentos (espaco_id, utente_id, consulta_id, registado_por, valor, metodo) values (%L,%L,%L,%L,50,%L)', c, ut, con, m_admin, 'numerario')));
  perform pg_temp.como(u_admin); j := public.conta_corrente(ut); execute 'reset role';
  out := out || pg_temp.chk('saldo em dívida = 60+15-50', '25.00', ((j->>'debito')::numeric - (j->>'credito')::numeric)::text);

  -- Caixa
  out := out || pg_temp.chk('abrir caixa do dia', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.caixas (espaco_id, dia, fundo_inicial, aberta_por) values (%L, current_date, 100, %L)', c, m_admin)));
  select id into cx from public.caixas where espaco_id = c;
  out := out || pg_temp.chk('segunda caixa no mesmo dia recusada', 'bloqueado', pg_temp.tentar(u_admin,
    format('insert into public.caixas (espaco_id, dia, aberta_por) values (%L, current_date, %L)', c, m_admin)));
  out := out || pg_temp.chk('saída de caixa', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.movimentos_caixa (caixa_id, espaco_id, tipo, valor, descricao, criado_por) values (%L,%L,%L,10,%L,%L)', cx, c, 'saida', 'Correio', m_admin)));
  out := out || pg_temp.chk('fechar caixa', 'ok', pg_temp.tentar(u_admin,
    format('update public.caixas set contado_numerario = 140, fechada_por = %L, fechada_em = now() where id = %L', m_admin, cx)));
  out := out || pg_temp.chk('pagamento num dia fechado recusado', 'bloqueado', pg_temp.tentar(u_admin,
    format('insert into public.pagamentos (espaco_id, utente_id, consulta_id, registado_por, valor, metodo) values (%L,%L,%L,%L,10,%L)', c, ut, con, m_admin, 'numerario')));
  out := out || pg_temp.chk('movimento em caixa fechada recusado', 'bloqueado', pg_temp.tentar(u_admin,
    format('insert into public.movimentos_caixa (caixa_id, espaco_id, tipo, valor, descricao, criado_por) values (%L,%L,%L,5,%L,%L)', cx, c, 'entrada', 'X', m_admin)));
  out := out || pg_temp.chk('administrativa não reabre caixa', 'bloqueado', pg_temp.tentar(u_admin,
    format('update public.caixas set fechada_em = null where id = %L', cx)));
  out := out || pg_temp.chk('dona reabre caixa', 'ok', pg_temp.tentar(u_dona,
    format('update public.caixas set fechada_em = null, fechada_por = null where id = %L', cx)));

  -- Fornecedores e despesas
  out := out || pg_temp.chk('administrativa cria fornecedor', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.fornecedores (espaco_id, nome, nif) values (%L,%L,%L)', c, 'Material Lda', '509999999')));
  select id into f from public.fornecedores where espaco_id = c;
  out := out || pg_temp.chk('regista despesa com IVA', 'ok', pg_temp.tentar(u_admin,
    format('insert into public.despesas (espaco_id, fornecedor_id, descricao, categoria, base, iva_taxa, iva, criado_por) values (%L,%L,%L,%L,100,23,23,%L)', c, f, 'Luvas', 'consumiveis', m_admin)));
  out := out || pg_temp.chk('médico não vê despesas', '0', pg_temp.contar(u_medico, format('select count(*) from public.despesas where espaco_id = %L', c)));
  out := out || pg_temp.chk('marcar paga sem data recusado', 'bloqueado', pg_temp.tentar(u_admin,
    format('update public.despesas set estado = %L where espaco_id = %L', 'paga', c)));
  out := out || pg_temp.chk('marcar paga', 'ok', pg_temp.tentar(u_admin,
    format('update public.despesas set estado = %L, pago_em = current_date, metodo = %L where espaco_id = %L', 'paga', 'transferencia', c)));
  out := out || pg_temp.chk('alterar valor de despesa recusado', 'bloqueado', pg_temp.tentar(u_admin,
    format('update public.despesas set base = 1 where espaco_id = %L', c)));

  -- Comissões
  out := out || pg_temp.chk('administrativa não define comissões', 'bloqueado', pg_temp.tentar(u_admin,
    format('insert into public.comissoes_regras (espaco_id, membro_id, tipo, valor) values (%L,%L,%L,40)', c, m_medico, 'percentagem')));
  out := out || pg_temp.chk('dona define 40%', 'ok', pg_temp.tentar(u_dona,
    format('insert into public.comissoes_regras (espaco_id, membro_id, tipo, valor) values (%L,%L,%L,40)', c, m_medico, 'percentagem')));
  perform pg_temp.tentar(u_dona, format('insert into public.prestadores (membro_id, espaco_id, retencao_pct) values (%L,%L,20)', m_medico, c));
  perform pg_temp.como(u_dona); j := public.mapa_comissoes(c, current_date - 1, current_date); execute 'reset role';
  out := out || pg_temp.chk('comissão 40% de 60', '24.00', j->0->>'comissao');
  out := out || pg_temp.chk('retenção 20% de 24', '4.80', j->0->>'retencao');
  perform pg_temp.como(u_medico); j := public.mapa_comissoes(c, current_date - 1, current_date); execute 'reset role';
  out := out || pg_temp.chk('médico vê o seu mapa', '1', jsonb_array_length(j)::text);
  out := out || pg_temp.chk('liquido tem de bater certo', 'bloqueado', pg_temp.tentar(u_dona,
    format('insert into public.pagamentos_prestadores (espaco_id, membro_id, periodo_de, periodo_ate, bruto, retencao, liquido, registado_por) values (%L,%L,current_date,current_date,24,4.8,20,%L)', c, m_medico, m_dona)));
  out := out || pg_temp.chk('pagar prestador', 'ok', pg_temp.tentar(u_dona,
    format('insert into public.pagamentos_prestadores (espaco_id, membro_id, periodo_de, periodo_ate, bruto, retencao, liquido, registado_por) values (%L,%L,current_date,current_date,24,4.8,19.2,%L)', c, m_medico, m_dona)));

  -- Relatório
  out := out || pg_temp.chk('administrativa não vê relatório', 'bloqueado', pg_temp.tentar(u_admin, format('select public.relatorio_financeiro(%L, current_date - 30, current_date)', c)));
  perform pg_temp.como(u_dona); j := public.relatorio_financeiro(c, current_date - 30, current_date); execute 'reset role';
  out := out || pg_temp.chk('recebido', '50.00', j->>'recebido');
  out := out || pg_temp.chk('IVA dedutível', '23.00', j->>'iva_dedutivel');
  out := out || pg_temp.chk('retenções', '4.80', j->>'retencoes');
  out := out || pg_temp.chk('resultado de caixa 50-123-19.2', '-92.20', j->>'resultado_caixa');

  raise exception E'RESULTADOS (tudo revertido)\n%', out;
end $do$;
