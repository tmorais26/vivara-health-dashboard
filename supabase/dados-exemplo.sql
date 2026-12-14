-- Dados de exemplo para o projeto de TESTES (vivara-testes). Nunca correr em produção.
-- Cria contas fictícias (@vivara-teste.invalid), uma clínica e um consultório individual, com
-- serviços, horários, utentes fictícios, consultas, pagamentos e um seguro com acordo.
-- Idempotente: se a clínica de exemplo já existir, não faz nada.
--
-- Uso (a palavra-passe das contas não fica no repositório):
--   set vivara.senha_exemplo = '...';   -- na mesma sessão, antes deste ficheiro
do $ex$
declare
  v_senha text := current_setting('vivara.senha_exemplo', true);
  u_dona uuid; u_med uuid; u_rec uuid; u_ind uuid;
  c uuid; ind uuid; m_dona uuid; m_med uuid; m_rec uuid; m_ind uuid;
  s1 uuid; s2 uuid; s_ind uuid; e_medis uuid; ut uuid[]; ut_ind uuid; con uuid;
  hoje date := (now() at time zone 'Europe/Lisbon')::date;
  i int;
begin
  if exists (select 1 from public.espacos where nome = 'Clínica Exemplo (testes)') then
    raise notice 'Dados de exemplo já existem: nada a fazer.';
    return;
  end if;
  -- Proteção: só no projeto de testes (sem dados reais).
  if (select count(*) from public.espacos) > 0 then
    raise exception 'Esta base já tem espaços: os dados de exemplo só se criam numa base de testes vazia.';
  end if;
  if coalesce(length(v_senha), 0) < 8 then
    raise exception 'Defina antes: set vivara.senha_exemplo = ''...'' (mín. 8 caracteres)';
  end if;

  -- Contas (email confirmado, entrada por email e palavra-passe).
  create temp table _contas (email text, nome text, id uuid default gen_random_uuid()) on commit drop;
  insert into _contas (email, nome) values
    ('dona.clinica@vivara-teste.invalid', 'Dra. Sofia Almeida'),
    ('medico.clinica@vivara-teste.invalid', 'Dr. Rui Costa'),
    ('rececao.clinica@vivara-teste.invalid', 'Marta Silva'),
    ('medico.individual@vivara-teste.invalid', 'Dra. Inês Pereira');
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
    phone_change, phone_change_token, reauthentication_token)
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
    extensions.crypt(v_senha, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', nome), now(), now(),
    '', '', '', '', '', '', '', ''
  from _contas;
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select gen_random_uuid(), id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
    'email', now(), now(), now()
  from _contas;
  select id into u_dona from _contas where email like 'dona.%';
  select id into u_med from _contas where email like 'medico.clinica%';
  select id into u_rec from _contas where email like 'rececao.%';
  select id into u_ind from _contas where email like 'medico.individual%';
  insert into public.medico_perfis (user_id, nome, especialidade)
  values (u_dona, 'Dra. Sofia Almeida', 'Medicina Geral e Familiar'),
         (u_med, 'Dr. Rui Costa', 'Medicina Interna'),
         (u_ind, 'Dra. Inês Pereira', 'Nutrição')
  on conflict (user_id) do nothing;

  -- Espaços e equipa (com a sessão de cada conta, como na aplicação).
  perform set_config('request.jwt.claims', json_build_object('sub', u_dona, 'role', 'authenticated')::text, true);
  c := public.criar_espaco('clinica', 'Clínica Exemplo (testes)', 'Dra. Sofia Almeida', 'medico');
  m_med := public.convidar_membro(c, 'medico.clinica@vivara-teste.invalid', 'Dr. Rui Costa', 'medico');
  m_rec := public.convidar_membro(c, 'rececao.clinica@vivara-teste.invalid', 'Marta Silva', 'administrativo');
  perform set_config('request.jwt.claims', json_build_object('sub', u_ind, 'role', 'authenticated')::text, true);
  ind := public.criar_espaco('individual', 'Consultório Dra. Inês (testes)', 'Dra. Inês Pereira', 'medico');
  perform set_config('request.jwt.claims', '', true);
  select id into m_dona from public.membros where espaco_id = c and papel_admin = 'dona';
  select id into m_ind from public.membros where espaco_id = ind;

  -- Serviços e horários (segunda a sexta, 9h–13h e 14h–18h).
  insert into public.servicos (espaco_id, nome, preco, duracao_min, iva_isencao)
    values (c, 'Primeira consulta', 60, 45, 'M07 — Isento artigo 9.º do CIVA') returning id into s1;
  insert into public.servicos (espaco_id, nome, preco, duracao_min, iva_isencao)
    values (c, 'Consulta de seguimento', 45, 30, 'M07 — Isento artigo 9.º do CIVA') returning id into s2;
  insert into public.servicos (espaco_id, nome, preco, duracao_min, iva_isencao)
    values (ind, 'Consulta de nutrição', 50, 45, 'M07 — Isento artigo 9.º do CIVA') returning id into s_ind;
  insert into public.horarios (espaco_id, membro_id, dia_semana, inicio, fim)
  select c, m, d, h.i, h.f from unnest(array[m_dona, m_med]) m, generate_series(1, 5) d,
    (values (time '09:00', time '13:00'), (time '14:00', time '18:00')) h(i, f);

  -- Seguro com acordo e tabela de preços.
  insert into public.entidades (espaco_id, nome, tipo) values (c, 'Médis', 'acordo') returning id into e_medis;
  insert into public.entidades (espaco_id, nome, tipo) values (c, 'Multicare', 'reembolso');
  insert into public.entidade_precos (espaco_id, entidade_id, servico_id, valor, copagamento)
    values (c, e_medis, s1, 50, 15), (c, e_medis, s2, 40, 10);

  -- Utentes fictícios (sem NIF: um NIF inventado pode pertencer a uma pessoa real).
  with novos as (
    insert into public.utentes (espaco_id, nome, email, telefone, nif, data_nascimento, sexo, subsistema, numero_beneficiario, criado_por)
    values
      (c, 'Ana Ferreira', 'ana.ferreira@vivara-teste.invalid', '910000001', null, '1985-03-12', 'F', 'Médis', 'MED-0001', m_dona),
      (c, 'Bruno Santos', 'bruno.santos@vivara-teste.invalid', '910000002', null, '1972-11-02', 'M', null, null, m_dona),
      (c, 'Carla Mendes', 'carla.mendes@vivara-teste.invalid', '910000003', null, '1990-07-25', 'F', 'Médis', 'MED-0002', m_med),
      (c, 'Duarte Rocha', 'duarte.rocha@vivara-teste.invalid', '910000004', null, '1968-01-30', 'M', null, null, m_med),
      (c, 'Eva Martins', 'eva.martins@vivara-teste.invalid', '910000005', null, '2001-09-14', 'F', null, null, m_rec)
    returning id)
  select array_agg(id) into ut from novos;
  insert into public.utentes (espaco_id, nome, email, criado_por)
    values (ind, 'Filipa Gomes', 'filipa.gomes@vivara-teste.invalid', m_ind) returning id into ut_ind;

  -- Consultas: algumas já realizadas (última semana) e outras marcadas (próximos dias).
  for i in 1..5 loop
    insert into public.consultas (espaco_id, utente_id, profissional_id, servico_id, inicio, duracao_min, valor, estado, criado_por)
    values (c, ut[i], case when i % 2 = 0 then m_med else m_dona end, case when i = 1 then s1 else s2 end,
            ((hoje - i) + time '10:00') at time zone 'Europe/Lisbon', 30, case when i = 1 then 60 else 45 end,
            'realizada', m_rec)
    returning id into con;
    -- Pagas ao balcão: as duas primeiras particulares.
    if i in (2, 4) then
      insert into public.pagamentos (espaco_id, utente_id, consulta_id, registado_por, valor, metodo, recebido_em, fatura_ref)
      values (c, ut[i], con, m_rec, 45, case when i = 2 then 'multibanco' else 'mbway' end, hoje - i, 'FR EX/' || i);
    end if;
    -- Utentes com Médis: regime com acordo (copagamento da tabela).
    if i in (1, 3) then
      update public.consultas set regime = 'acordo', entidade_id = e_medis,
        copagamento = case when i = 1 then 15 else 10 end, valor = case when i = 1 then 50 else 40 end,
        estado_entidade = 'por_faturar', estado_entidade_em = now()
      where id = con;
    end if;
  end loop;
  for i in 1..5 loop
    insert into public.consultas (espaco_id, utente_id, profissional_id, servico_id, inicio, duracao_min, valor, estado, criado_por)
    values (c, ut[i], case when i % 2 = 0 then m_dona else m_med end, s2,
            ((hoje + i) + (time '09:00' + (i * interval '1 hour'))) at time zone 'Europe/Lisbon', 30, 45, 'agendada', m_rec);
  end loop;
  insert into public.consultas (espaco_id, utente_id, profissional_id, servico_id, inicio, duracao_min, valor, estado, criado_por)
  values (ind, ut_ind, m_ind, s_ind, ((hoje - 2) + time '15:00') at time zone 'Europe/Lisbon', 45, 50, 'realizada', m_ind),
         (ind, ut_ind, m_ind, s_ind, ((hoje + 7) + time '15:00') at time zone 'Europe/Lisbon', 45, 50, 'agendada', m_ind);

  -- Análises de exemplo da Filipa Gomes (consultório): 5 colheitas em 18 meses, 10 marcadores,
  -- com 2 valores fora da referência na última (para ver os indicadores e a evolução).
  declare
    v_an uuid;
    datas date[] := array[hoje - 540, hoje - 430, hoje - 300, hoje - 190, hoje - 20];
    marc text[] := array['Glicose','HbA1c','Colesterol LDL','Colesterol HDL','Triglicéridos','Ferritina','Vitamina D','TSH','PCR ultrassensível','Hemoglobina'];
    uni text[] := array['mg/dL','%','mg/dL','mg/dL','mg/dL','ng/mL','ng/mL','µUI/mL','mg/L','g/dL'];
    rmin numeric[] := array[70,4.0,null,50,null,15,30,0.4,null,12];
    rmax numeric[] := array[100,5.6,116,null,150,150,100,4.0,3,15.5];
    v numeric[] := array[
      92,96,101,104,99, 5.3,5.4,5.6,5.8,5.6, 128,134,121,112,124, 58,55,57,61,63, 140,162,171,138,118,
      22,18,14,12,19, 18,22,31,38,26, 2.1,2.4,2.2,2.6,2.3, 1.2,2.8,3.6,1.9,1.1, 13.1,12.8,12.2,11.8,12.6];
    k int; j int;
  begin
    for k in 1..5 loop
      insert into public.analises (espaco_id, utente_id, autor_id, data_colheita, laboratorio, titulo)
      values (ind, ut_ind, m_ind, datas[k], case when k % 2 = 0 then 'Laboratório B' else 'Laboratório A' end,
              'Análises de rotina')
      returning id into v_an;
      for j in 1..10 loop
        insert into public.resultados (analise_id, espaco_id, utente_id, autor_id, marcador, valor, unidade, ref_min, ref_max)
        values (v_an, ind, ut_ind, m_ind, marc[j], v[(j - 1) * 5 + k], uni[j], rmin[j], rmax[j]);
      end loop;
    end loop;
  end;

  raise notice 'Dados de exemplo criados: clínica %, consultório %', c, ind;
end $ex$;
