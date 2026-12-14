-- Mais dados de exemplo para o CONSULTÓRIO INDIVIDUAL do projeto de TESTES (vivara-testes).
-- Nunca correr em produção. Corre depois de supabase/dados-exemplo.sql.
--
-- Acrescenta ao «Consultório Dra. Inês (testes)» oito utentes fictícios com casos metabólicos e
-- hormonais (diabetes tipo 2, dislipidemia, SOP, obesidade com GLP-1, hipotiroidismo, anemia,
-- pré-diabetes com hipertensão e um check-up), e tudo o que a ficha mostra: consultas (realizadas,
-- hoje, amanhã, futuras, faltas, canceladas, por fechar, videoconsulta), pagamentos e valores por
-- cobrar, análises com evolução e alvos, medicação e alergias, diário e observações, pedidos de
-- exame, requisições, documentos, mensagens e lista de espera. Também horários e serviços.
-- As datas são relativas ao dia em que corre. Sem NIF nem n.º de utente (podiam ser de alguém).
-- Idempotente: se a Helena Rodrigues já existir no consultório, não faz nada.
do $ex$
declare
  ind uuid; m uuid; s_prim uuid; s_seg uuid; s_glp uuid; s_nut uuid;
  hoje date := (now() at time zone 'Europe/Lisbon')::date;
  cab jsonb;
  hel uuid; mig uuid; sof uuid; rui uuid; ter uuid; joa uuid; car uuid; ped uuid;
  c uuid;
begin
  select id into ind from public.espacos where nome = 'Consultório Dra. Inês (testes)' and tipo = 'individual';
  if ind is null then
    raise exception 'Falta o consultório de exemplo: corra antes supabase/dados-exemplo.sql (só em testes).';
  end if;
  select id into m from public.membros where espaco_id = ind and estado = 'ativo' order by criado_em limit 1;
  if exists (select 1 from public.utentes where espaco_id = ind and nome = 'Helena Rodrigues') then
    raise notice 'Dados do consultório já existem: nada a fazer.';
    return;
  end if;
  cab := jsonb_build_object('nome', 'Dra. Inês Pereira', 'funcao', 'Nutrição', 'cedula', null,
                            'local', 'Lisboa', 'espaco', 'Consultório Dra. Inês (testes)');

  -- Serviços e horário (segunda a sexta, 9h–13h e 14h–19h).
  select id into s_nut from public.servicos where espaco_id = ind order by nome limit 1;
  insert into public.servicos (espaco_id, nome, preco, duracao_min, iva_isencao)
    values (ind, 'Primeira consulta de nutrição', 75, 60, 'M07 — Isento artigo 9.º do CIVA') returning id into s_prim;
  insert into public.servicos (espaco_id, nome, preco, duracao_min, iva_isencao)
    values (ind, 'Consulta de seguimento', 45, 30, 'M07 — Isento artigo 9.º do CIVA') returning id into s_seg;
  insert into public.servicos (espaco_id, nome, preco, duracao_min, iva_isencao)
    values (ind, 'Acompanhamento GLP-1', 40, 30, 'M07 — Isento artigo 9.º do CIVA') returning id into s_glp;
  if not exists (select 1 from public.horarios where membro_id = m) then
    insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim)
    select ind, m, d, h.i, h.f from generate_series(1, 5) d,
      (values (time '09:00', time '13:00'), (time '14:00', time '19:00')) h(i, f);
  end if;

  -- Utentes
  insert into public.utentes (espaco_id, nome, email, telefone, data_nascimento, sexo, cidade, subsistema, criado_por, chat_estado)
  values (ind, 'Helena Rodrigues', 'helena.rodrigues@vivara-teste.invalid', '910000101', '1972-04-18', 'F', 'Lisboa', null, m, 'ativo')
  returning id into hel;
  insert into public.utentes (espaco_id, nome, email, telefone, data_nascimento, sexo, cidade, criado_por)
  values (ind, 'Miguel Oliveira', 'miguel.oliveira@vivara-teste.invalid', '910000102', '1979-09-03', 'M', 'Oeiras', m)
  returning id into mig;
  insert into public.utentes (espaco_id, nome, email, telefone, data_nascimento, sexo, cidade, criado_por)
  values (ind, 'Sofia Marques', 'sofia.marques@vivara-teste.invalid', '910000103', '1994-01-27', 'F', 'Lisboa', m)
  returning id into sof;
  insert into public.utentes (espaco_id, nome, email, telefone, data_nascimento, sexo, cidade, subsistema, numero_beneficiario, criado_por, chat_estado)
  values (ind, 'Rui Almeida', 'rui.almeida@vivara-teste.invalid', '910000104', '1985-06-11', 'M', 'Amadora', 'Médis', 'MED-TESTE-104', m, 'ativo')
  returning id into rui;
  insert into public.utentes (espaco_id, nome, email, telefone, data_nascimento, sexo, cidade, subsistema, criado_por)
  values (ind, 'Teresa Fonseca', 'teresa.fonseca@vivara-teste.invalid', '910000105', '1965-12-02', 'F', 'Cascais', 'ADSE', m)
  returning id into ter;
  insert into public.utentes (espaco_id, nome, email, telefone, data_nascimento, sexo, cidade, criado_por)
  values (ind, 'Joana Pires', 'joana.pires@vivara-teste.invalid', '910000106', '1997-08-21', 'F', 'Lisboa', m)
  returning id into joa;
  insert into public.utentes (espaco_id, nome, telefone, data_nascimento, sexo, cidade, criado_por)
  values (ind, 'Carlos Neves', '910000107', '1959-03-14', 'M', 'Sintra', m)
  returning id into car;
  insert into public.utentes (espaco_id, nome, email, telefone, data_nascimento, sexo, cidade, criado_por)
  values (ind, 'Pedro Vaz', 'pedro.vaz@vivara-teste.invalid', '910000108', '1988-10-30', 'M', 'Lisboa', m)
  returning id into ped;

  -- Consultas. pg_temp.con(utente, dia relativo, hora, serviço, valor, estado, método de pagamento ou null, tipo)
  create function pg_temp.con(p_esp uuid, p_m uuid, p_ut uuid, p_dia date, p_hora time, p_serv uuid, p_dur int,
                              p_valor numeric, p_estado text, p_pago text, p_tipo text default 'presencial')
  returns uuid language plpgsql as $f$
  declare v uuid;
  begin
    insert into public.consultas (espaco_id, utente_id, profissional_id, servico_id, inicio, duracao_min, valor, estado, tipo, criado_por,
                                  video_link)
    values (p_esp, p_ut, p_m, p_serv, (p_dia + p_hora) at time zone 'Europe/Lisbon', p_dur, p_valor, p_estado, p_tipo, p_m,
            case when p_tipo = 'video' then 'https://meet.jit.si/vivara-teste-' || left(p_ut::text, 8) end)
    returning id into v;
    if p_pago is not null then
      insert into public.pagamentos (espaco_id, utente_id, consulta_id, registado_por, valor, metodo, recebido_em, fatura_ref)
      values (p_esp, p_ut, v, p_m, p_valor, p_pago, p_dia, 'FR TESTE/' || to_char(p_dia, 'YYMMDD') || '-' || left(v::text, 4));
    end if;
    return v;
  end $f$;

  -- Helena: diabetes tipo 2
  perform pg_temp.con(ind, m, hel, hoje - 90, '10:00', s_prim, 60, 75, 'realizada', 'mbway');
  perform pg_temp.con(ind, m, hel, hoje - 45, '10:00', s_seg, 30, 45, 'realizada', 'cartao');
  c := pg_temp.con(ind, m, hel, hoje - 7, '10:00', s_seg, 30, 45, 'realizada', null);   -- por cobrar
  perform pg_temp.con(ind, m, hel, hoje + 10, '14:00', s_seg, 30, 45, 'agendada', null);
  -- Miguel: dislipidemia
  perform pg_temp.con(ind, m, mig, hoje - 60, '11:00', s_prim, 60, 75, 'realizada', 'numerario');
  perform pg_temp.con(ind, m, mig, hoje - 20, '11:00', s_seg, 30, 45, 'realizada', 'cartao');
  perform pg_temp.con(ind, m, mig, hoje + 3, '09:00', s_seg, 30, 45, 'agendada', null);
  -- Sofia: SOP
  perform pg_temp.con(ind, m, sof, hoje - 75, '17:00', s_prim, 60, 75, 'realizada', 'mbway');
  perform pg_temp.con(ind, m, sof, hoje - 30, '17:30', s_seg, 30, 45, 'falta', null);
  perform pg_temp.con(ind, m, sof, hoje, '11:30', s_seg, 30, 45, 'agendada', null);
  -- Rui: obesidade com semaglutido
  perform pg_temp.con(ind, m, rui, hoje - 120, '09:00', s_prim, 60, 75, 'realizada', 'transferencia');
  perform pg_temp.con(ind, m, rui, hoje - 90, '09:30', s_glp, 30, 40, 'realizada', 'mbway');
  perform pg_temp.con(ind, m, rui, hoje - 60, '09:30', s_glp, 30, 40, 'realizada', 'mbway');
  perform pg_temp.con(ind, m, rui, hoje - 30, '09:30', s_glp, 30, 40, 'realizada', 'mbway', 'video');
  perform pg_temp.con(ind, m, rui, hoje - 1, '09:30', s_glp, 30, 40, 'realizada', null);  -- por cobrar
  c := pg_temp.con(ind, m, rui, hoje, '10:00', s_glp, 30, 40, 'agendada', null);
  update public.consultas set presenca = 'chegou', chegou_em = now(), confirmacao = 'confirmada' where id = c;
  perform pg_temp.con(ind, m, rui, hoje + 14, '10:30', s_glp, 30, 40, 'agendada', null);
  -- Teresa: hipotiroidismo
  perform pg_temp.con(ind, m, ter, hoje - 100, '14:00', s_prim, 60, 75, 'realizada', 'multibanco');
  perform pg_temp.con(ind, m, ter, hoje - 40, '14:00', s_seg, 30, 45, 'realizada', 'transferencia');
  perform pg_temp.con(ind, m, ter, hoje - 12, '14:00', s_seg, 30, 45, 'cancelada', null);
  perform pg_temp.con(ind, m, ter, hoje + 1, '10:00', s_seg, 30, 45, 'agendada', null);  -- amanhã, por confirmar
  -- Joana: anemia ferropénica
  perform pg_temp.con(ind, m, joa, hoje - 50, '18:00', s_prim, 60, 75, 'realizada', 'mbway');
  perform pg_temp.con(ind, m, joa, hoje - 15, '18:00', s_seg, 30, 45, 'realizada', 'mbway', 'video');
  c := pg_temp.con(ind, m, joa, hoje + 1, '11:00', s_seg, 30, 45, 'agendada', null);
  update public.consultas set confirmacao = 'confirmada', confirmacao_em = now() where id = c;
  -- Carlos: pré-diabetes e hipertensão
  perform pg_temp.con(ind, m, car, hoje - 35, '10:00', s_prim, 60, 75, 'realizada', 'numerario');
  perform pg_temp.con(ind, m, car, hoje - 10, '16:00', s_seg, 30, 45, 'falta', null);
  perform pg_temp.con(ind, m, car, hoje - 2, '11:00', s_seg, 30, 45, 'agendada', null);  -- por fechar
  perform pg_temp.con(ind, m, car, hoje + 5, '10:00', s_seg, 30, 45, 'agendada', null);
  -- Pedro: check-up, videoconsulta hoje
  perform pg_temp.con(ind, m, ped, hoje - 200, '12:00', s_prim, 60, 75, 'realizada', 'cartao');
  perform pg_temp.con(ind, m, ped, hoje, '16:00', s_seg, 30, 45, 'agendada', null, 'video');
  -- Hoje também: Helena às 9h30 (confirmada)
  c := pg_temp.con(ind, m, hel, hoje, '09:30', s_seg, 30, 45, 'agendada', null);
  update public.consultas set confirmacao = 'confirmada', confirmacao_em = now() where id = c;

  -- Valor avulso por cobrar
  insert into public.itens_cobranca (espaco_id, utente_id, descricao, valor, data, criado_por)
  values (ind, hel, 'Plano alimentar personalizado (4 semanas)', 30, hoje - 7, m);

  -- Análises. pg_temp.ana(utente, dia, laboratório, título, tipo, [[marcador, valor, unidade, ref_min, ref_max], ...])
  create function pg_temp.ana(p_esp uuid, p_m uuid, p_ut uuid, p_dia date, p_lab text, p_tit text, p_tipo text, p_r jsonb)
  returns void language plpgsql as $f$
  declare a uuid; r jsonb;
  begin
    insert into public.analises (espaco_id, utente_id, autor_id, data_colheita, laboratorio, titulo, tipo)
    values (p_esp, p_ut, p_m, p_dia, p_lab, p_tit, p_tipo) returning id into a;
    for r in select * from jsonb_array_elements(p_r) loop
      insert into public.resultados (analise_id, espaco_id, utente_id, autor_id, marcador, valor, unidade, ref_min, ref_max)
      values (a, p_esp, p_ut, p_m, r->>0, (r->>1)::numeric, r->>2, (r->>3)::numeric, (r->>4)::numeric);
    end loop;
  end $f$;
  -- Série de um painel em várias datas: mesmos marcadores, valores por data.
  create function pg_temp.serie(p_esp uuid, p_m uuid, p_ut uuid, p_dias int[], p_lab text, p_tit text, p_tipo text, p_m_def jsonb, p_vals jsonb)
  returns void language plpgsql as $f$
  declare k int; j int; rows jsonb;
  begin
    for k in 1..array_length(p_dias, 1) loop
      rows := '[]'::jsonb;
      for j in 0..jsonb_array_length(p_m_def) - 1 loop
        if (p_vals->j->>(k - 1)) is not null then
          rows := rows || jsonb_build_array(jsonb_build_array(p_m_def->j->>0, (p_vals->j->>(k - 1))::numeric,
                    p_m_def->j->>1, p_m_def->j->2, p_m_def->j->3));
        end if;
      end loop;
      perform pg_temp.ana(p_esp, p_m, p_ut, (now() at time zone 'Europe/Lisbon')::date + p_dias[k], p_lab, p_tit, p_tipo, rows);
    end loop;
  end $f$;

  -- Helena
  perform pg_temp.serie(ind, m, hel, array[-100, -50, -10], 'Germano de Sousa', 'Análises de rotina', 'analises',
    '[["Glicose em jejum","mg/dL",70,100],["HbA1c","%",4,5.6],["Colesterol LDL","mg/dL",null,116],["Triglicerídeos","mg/dL",null,150],["Creatinina","mg/dL",0.5,1.1]]',
    '[[148,126,112],[7.6,7.0,6.6],[124,110,98],[210,170,142],[0.9,0.9,0.95]]');
  perform pg_temp.serie(ind, m, hel, array[-90, -45, -7], null, 'Avaliação antropométrica', 'outro',
    '[["Peso","kg",null,null],["IMC","kg/m²",18.5,24.9],["Perímetro abdominal","cm",null,88]]',
    '[[84.0,80.5,78.2],[31.6,30.3,29.4],[104,99,96]]');
  -- Miguel
  perform pg_temp.serie(ind, m, mig, array[-70, -25], 'Joaquim Chaves', 'Perfil lipídico', 'analises',
    '[["Colesterol total","mg/dL",null,190],["Colesterol LDL","mg/dL",null,116],["Colesterol HDL","mg/dL",40,null],["Triglicerídeos","mg/dL",null,150],["ALT (TGP)","U/L",null,41]]',
    '[[262,221],[178,139],[38,42],[195,160],[48,39]]');
  -- Sofia
  perform pg_temp.serie(ind, m, sof, array[-80, -20], 'Synlab', 'Avaliação metabólica e hormonal', 'analises',
    '[["Insulina em jejum","µUI/mL",2.6,24.9],["HOMA-IR","",null,2.5],["Testosterona total","ng/dL",8,60],["Glicose em jejum","mg/dL",70,100],["Vitamina D (25-OH)","ng/mL",30,100]]',
    '[[22,15],[4.8,3.1],[78,61],[98,90],[18,27]]');
  perform pg_temp.serie(ind, m, sof, array[-75, -20], null, 'Avaliação antropométrica', 'outro',
    '[["Peso","kg",null,null],["IMC","kg/m²",18.5,24.9]]', '[[76.0,72.4],[27.9,26.6]]');
  -- Rui
  perform pg_temp.serie(ind, m, rui, array[-120, -90, -60, -30, -1], null, 'Avaliação antropométrica', 'outro',
    '[["Peso","kg",null,null],["IMC","kg/m²",18.5,24.9],["Perímetro abdominal","cm",null,102]]',
    '[[112,108.5,104.1,100.8,98.6],[35.4,34.3,32.9,31.8,31.1],[121,117,113,110,108]]');
  perform pg_temp.serie(ind, m, rui, array[-125, -5], 'Germano de Sousa', 'Análises de controlo', 'analises',
    '[["HbA1c","%",4,5.6],["Glicose em jejum","mg/dL",70,100],["Colesterol LDL","mg/dL",null,116],["Triglicerídeos","mg/dL",null,150],["ALT (TGP)","U/L",null,41],["Ácido úrico","mg/dL",3.5,7.2]]',
    '[[6.1,5.6],[109,94],[142,118],[230,150],[62,38],[8.1,7.0]]');
  -- Teresa
  perform pg_temp.serie(ind, m, ter, array[-105, -45, -14], 'Joaquim Chaves', 'Função tiroideia', 'analises',
    '[["TSH","µUI/mL",0.4,4.0],["T4 livre","ng/dL",0.9,1.7],["Colesterol LDL","mg/dL",null,116],["Vitamina B12","pg/mL",200,900]]',
    '[[7.8,4.6,2.4],[0.8,1.0,1.2],[138,126,119],[240,320,410]]');
  -- Joana
  perform pg_temp.serie(ind, m, joa, array[-55, -16], 'Synlab', 'Hemograma e ferro', 'analises',
    '[["Hemoglobina","g/dL",12,15.5],["Ferritina","ng/mL",15,150],["Vitamina D (25-OH)","ng/mL",30,100],["Vitamina B12","pg/mL",200,900],["Ácido fólico","ng/mL",3,17]]',
    '[[10.9,12.4],[7,26],[14,31],[260,300],[4.1,6.0]]');
  -- Carlos
  perform pg_temp.serie(ind, m, car, array[-400, -36], 'Germano de Sousa', 'Análises de rotina', 'analises',
    '[["Glicose em jejum","mg/dL",70,100],["HbA1c","%",4,5.6],["Colesterol LDL","mg/dL",null,116],["Creatinina","mg/dL",0.7,1.2]]',
    '[[104,112],[5.8,6.0],[138,131],[1.1,1.2]]');
  perform pg_temp.serie(ind, m, car, array[-35, -3], null, 'Sinais vitais', 'outro',
    '[["Tensão arterial sistólica","mmHg",null,140],["Tensão arterial diastólica","mmHg",null,90],["Peso","kg",null,null]]',
    '[[148,138],[92,86],[88.5,87.4]]');
  -- Pedro
  perform pg_temp.serie(ind, m, ped, array[-205], 'Joaquim Chaves', 'Check-up anual', 'analises',
    '[["Glicose em jejum","mg/dL",70,100],["HbA1c","%",4,5.6],["Colesterol LDL","mg/dL",null,116],["Colesterol HDL","mg/dL",40,null],["TSH","µUI/mL",0.4,4.0],["Ferritina","ng/mL",30,400],["Vitamina D (25-OH)","ng/mL",30,100],["Hemoglobina","g/dL",13,17]]',
    '[[88],[5.2],[96],[55],[1.8],[140],[34],[15.1]]');

  -- Alvos definidos pela profissional
  insert into public.alvos_marcador (espaco_id, utente_id, autor_id, marcador, alvo_min, alvo_max, justificacao) values
    (ind, hel, m, 'HbA1c', null, 7.0, 'Alvo individual acordado com o médico assistente'),
    (ind, hel, m, 'Glicose em jejum', 80, 130, 'Alvo para diabetes tipo 2'),
    (ind, mig, m, 'Colesterol LDL', null, 100, 'Risco cardiovascular moderado'),
    (ind, rui, m, 'Peso', null, 95, 'Meta a 12 meses com semaglutido'),
    (ind, ter, m, 'TSH', 0.5, 2.5, 'Idade e sintomas');

  -- Medicação habitual e alergias
  insert into public.medicacoes (espaco_id, utente_id, autor_id, dci, nome_comercial, dosagem, forma, via, posologia, inicio, fim, cronica, motivo, origem, estado, estado_motivo) values
    (ind, hel, m, 'Metformina', 'Glucophage', '1000 mg', 'Comprimido', 'Oral', '1 comprimido ao pequeno-almoço e ao jantar', hoje - 400, null, true, 'Diabetes tipo 2', 'externa', 'ativa', null),
    (ind, mig, m, 'Rosuvastatina', null, '10 mg', 'Comprimido', 'Oral', '1 comprimido ao deitar', hoje - 25, null, true, 'Dislipidemia', 'externa', 'ativa', null),
    (ind, sof, m, 'Metformina', null, '500 mg', 'Comprimido', 'Oral', '1 comprimido ao jantar', hoje - 70, null, true, 'Síndrome do ovário poliquístico', 'externa', 'ativa', null),
    (ind, rui, m, 'Semaglutido', 'Ozempic', '0,5 mg', 'Solução injetável', 'Subcutânea', '1 injeção por semana', hoje - 120, hoje - 61, false, 'Obesidade', 'externa', 'terminada', 'Subida de dose'),
    (ind, rui, m, 'Semaglutido', 'Ozempic', '1 mg', 'Solução injetável', 'Subcutânea', '1 injeção por semana, ao domingo', hoje - 60, null, true, 'Obesidade', 'externa', 'ativa', null),
    (ind, ter, m, 'Levotiroxina', 'Letter', '50 µg', 'Comprimido', 'Oral', '1 comprimido em jejum', hoje - 400, hoje - 46, true, 'Hipotiroidismo', 'externa', 'terminada', 'Ajuste de dose'),
    (ind, ter, m, 'Levotiroxina', 'Letter', '75 µg', 'Comprimido', 'Oral', '1 comprimido em jejum, 30 minutos antes do pequeno-almoço', hoje - 45, null, true, 'Hipotiroidismo', 'externa', 'ativa', null),
    (ind, joa, m, 'Sulfato ferroso', null, '329,7 mg', 'Comprimido', 'Oral', '1 comprimido por dia, longe das refeições', hoje - 55, hoje + 35, false, 'Anemia ferropénica', 'externa', 'ativa', null),
    (ind, joa, m, 'Colecalciferol', null, '25 000 UI', 'Solução oral', 'Oral', '1 ampola por mês', hoje - 55, null, false, 'Défice de vitamina D', 'habitual', 'ativa', null),
    (ind, car, m, 'Perindopril', null, '5 mg', 'Comprimido', 'Oral', '1 comprimido de manhã', hoje - 700, null, true, 'Hipertensão arterial', 'externa', 'ativa', null);
  insert into public.alergias (espaco_id, utente_id, autor_id, substancia, reacao, gravidade) values
    (ind, joa, m, 'Penicilina', 'Erupção cutânea', 'moderada'),
    (ind, mig, m, 'Frutos de casca rija', 'Edema da glote em 2019', 'grave'),
    (ind, ter, m, 'Ácido acetilsalicílico', 'Urticária', 'ligeira');

  -- O meu diário (notas da profissional) e observações
  insert into public.diarios (espaco_id, utente_id, autor_id, texto, visibilidade, criado_em) values
    (ind, hel, m, 'Boa adesão ao plano. Reduziu pão branco e sumos. Caminha 30 min, 4 vezes por semana. Próximo passo: jantar mais cedo.', 'privado', now() - interval '7 days'),
    (ind, hel, m, 'Primeira consulta: refere cansaço depois do almoço e fome ao fim da tarde. Plano com 5 refeições e hidratos ao almoço.', 'privado', now() - interval '90 days'),
    (ind, rui, m, 'Náuseas ligeiras nas duas primeiras semanas da dose de 1 mg, já resolvidas. Manter proteína ≥ 1,2 g/kg para preservar massa magra.', 'privado', now() - interval '1 day'),
    (ind, sof, m, 'Faltou à consulta de seguimento sem avisar. Enviar mensagem a propor nova data.', 'privado', now() - interval '30 days'),
    (ind, joa, m, 'Melhorou a energia. Explicar de novo como tomar o ferro (com vitamina C, longe do café).', 'privado', now() - interval '15 days');
  insert into public.observacoes (espaco_id, utente_id, autor_id, texto, visibilidade, criado_em) values
    (ind, ter, m, 'TSH dentro do alvo com 75 µg. Pedir controlo daqui a 3 meses.', 'publico', now() - interval '14 days'),
    (ind, mig, m, 'LDL a descer com estatina e dieta mediterrânica, ainda acima do alvo de 100.', 'publico', now() - interval '20 days');

  -- Pedidos de exame (um em atraso) e requisições
  insert into public.pedidos_exame (espaco_id, utente_id, autor_id, descricao, pedido_em, prazo, estado) values
    (ind, hel, m, 'HbA1c e perfil lipídico', hoje - 7, hoje + 20, 'pendente'),
    (ind, rui, m, 'Hemograma, função hepática e renal', hoje - 1, hoje + 14, 'pendente'),
    (ind, mig, m, 'Perfil lipídico depois de 3 meses de estatina', hoje - 20, hoje - 2, 'pendente'),
    (ind, ter, m, 'TSH e T4 livre', hoje - 45, hoje - 15, 'recebido');
  insert into public.requisicoes (espaco_id, utente_id, autor_id, entidade, entidade_nome, numero_beneficiario, exames, informacao_clinica, urgente, cabecalho, emitida_em) values
    (ind, hel, m, 'particular', null, null, '[{"nome":"Hemoglobina A1c (HbA1c)"},{"nome":"Glicose em jejum"},{"nome":"Perfil lipídico"}]',
     'Diabetes tipo 2 em acompanhamento nutricional.', false, cab, now() - interval '7 days'),
    (ind, rui, m, 'seguro', 'Médis', 'MED-TESTE-104', '[{"nome":"Hemograma"},{"nome":"ALT (TGP)"},{"nome":"AST (TGO)"},{"nome":"Creatinina"}]',
     'Obesidade em tratamento com semaglutido.', false, cab, now() - interval '1 day');

  -- Documentos emitidos (sem PDF guardado: anteriores à vinheta)
  insert into public.documentos_emitidos (espaco_id, utente_id, autor_id, tipo, titulo, corpo, cabecalho) values
    (ind, hel, m, 'presenca', 'Declaração de presença',
     'Declara-se, para os devidos efeitos, que Helena Rodrigues esteve presente em consulta de Nutrição no dia ' || to_char(hoje - 7, 'DD/MM/YYYY') || ', entre as 10:00 e as 10:30.', cab),
    (ind, joa, m, 'presenca', 'Declaração de presença',
     'Declara-se, para os devidos efeitos, que Joana Pires esteve presente em consulta de Nutrição (videoconsulta) no dia ' || to_char(hoje - 15, 'DD/MM/YYYY') || '.', cab),
    (ind, rui, m, 'relatorio', 'Relatório de acompanhamento nutricional',
     'Utente em acompanhamento nutricional há 4 meses, com semaglutido prescrito pelo médico assistente. Perda de 13,4 kg (de 112 para 98,6 kg) e redução do perímetro abdominal de 121 para 108 cm. Melhoria da HbA1c (6,1 para 5,6 %) e da ALT. Mantém plano alimentar e treino de força.', cab);

  -- Mensagens (chat com o utente)
  insert into public.chat_mensagens (espaco_id, utente_id, autor_membro_id, do_utente, texto, criada_em) values
    (ind, hel, null, true, 'Bom dia, Dra. Inês. Os valores da glicose em jejum esta semana andaram entre 105 e 115. Está bem assim?', now() - interval '2 days'),
    (ind, hel, m, false, 'Bom dia, Helena. Está a ir no bom caminho. Continue a registar e falamos na consulta.', now() - interval '2 days' + interval '3 hours'),
    (ind, hel, null, true, 'Obrigada! Posso trocar o lanche da tarde por iogurte grego?', now() - interval '5 hours'),
    (ind, rui, null, true, 'Esta semana tive menos fome e enjoos só no primeiro dia depois da injeção.', now() - interval '1 day'),
    (ind, rui, m, false, 'Ótimo. Lembre-se de priorizar a proteína nas refeições. Até amanhã.', now() - interval '20 hours');

  -- Lista de espera
  insert into public.lista_espera (espaco_id, utente_id, profissional_id, nota, criado_por) values
    (ind, ped, m, 'Gostava de antecipar a revisão anual.', m),
    (ind, sof, m, 'Prefere fim da tarde, depois das 18h.', m);

  raise notice 'Consultório de exemplo: 8 utentes acrescentados.';
end $ex$;
