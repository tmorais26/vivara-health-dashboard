-- Agendamento online (marcar e alterar pelo utente) só para clínicas — cada médico da clínica
-- decide se aparece. Médicos individuais (Plano Médico) não têm esta funcionalidade.
-- E integração com a app do utente: vê a disponibilidade das suas clínicas e marca pela app,
-- ficando a consulta na sua ficha (sem criar utentes duplicados).

alter table public.espacos add constraint marcacao_online_so_clinicas
  check (not marcacao_online or tipo = 'clinica');

-- O utente só altera consultas de clínicas.
create or replace function public.pode_utente_alterar(c public.consultas)
returns boolean language sql stable security definer set search_path = public as $$
  select c.estado = 'agendada' and c.presenca is null
     and exists (select 1 from public.espacos e where e.id = c.espaco_id and e.tipo = 'clinica'
                 and c.inicio > now() + make_interval(hours => e.alteracao_ate_h))
     and exists (select 1 from public.horarios h where h.membro_id = c.profissional_id)
$$;
revoke execute on function public.pode_utente_alterar(public.consultas) from public, anon, authenticated;

-- Pedidos feitos pela app já sabem quem é o utente.
alter table public.marcacoes_online alter column telefone drop not null;
alter table public.marcacoes_online add constraint marcacoes_contacto
  check (telefone is not null or utente_id is not null);

create or replace function public.concretizar_marcacao(p_pedido uuid, p_por uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare m public.marcacoes_online; v_utente uuid; v_consulta uuid; v_preco numeric;
begin
  select * into m from public.marcacoes_online where id = p_pedido for update;
  if m.estado <> 'pendente' then raise exception 'Pedido já tratado'; end if;
  v_utente := m.utente_id;
  if v_utente is null then
    select u.id into v_utente from public.utentes u
    where u.espaco_id = m.espaco_id
      and ((m.email is not null and lower(u.email) = lower(m.email))
           or regexp_replace(coalesce(u.telefone, ''), '\D', '', 'g') = regexp_replace(m.telefone, '\D', '', 'g'))
    order by u.criado_em limit 1;
  end if;
  if v_utente is null then
    insert into public.utentes (espaco_id, nome, email, telefone, data_nascimento, criado_por)
    values (m.espaco_id, trim(m.nome), m.email, m.telefone, m.data_nascimento, m.profissional_id)
    returning id into v_utente;
  end if;
  select preco into v_preco from public.servicos where id = m.servico_id;
  insert into public.consultas (espaco_id, utente_id, profissional_id, inicio, duracao_min, criado_por,
                                servico_id, valor, motivo)
  values (m.espaco_id, v_utente, m.profissional_id, m.inicio, m.duracao_min, coalesce(p_por, m.profissional_id),
          m.servico_id, v_preco, left('Marcação online' || coalesce(': ' || m.nota, ''), 300))
  returning id into v_consulta;
  update public.marcacoes_online set estado = 'aceite', consulta_id = v_consulta, utente_id = v_utente,
    decidido_por = p_por, decidido_em = now() where id = m.id;
  return v_consulta;
end $$;
revoke execute on function public.concretizar_marcacao(uuid, uuid) from public, anon, authenticated;

-- App: as clínicas onde a conta está ligada (e se têm marcação online).
create or replace function public.minhas_clinicas_app()
returns table (espaco_id uuid, nome text, slug text, marcacao_online boolean, marcacao_auto boolean)
language sql stable security definer set search_path = public as $$
  select distinct e.id, e.nome, case when e.marcacao_online then e.slug end,
         e.marcacao_online and e.tipo = 'clinica', e.marcacao_auto
  from public.utente_contas uc
  join public.utentes u on u.id = uc.utente_id
  join public.espacos e on e.id = u.espaco_id
  where uc.user_id = auth.uid() and e.tipo = 'clinica'
$$;
revoke execute on function public.minhas_clinicas_app() from public, anon;

-- App: marcar como utente já identificado (a disponibilidade vem de pagina_marcacao/vagas_online).
create or replace function public.marcar_app(p_slug text, p_servico uuid, p_profissional uuid,
                                             p_inicio timestamptz, p_nota text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.espacos; s public.servicos; u public.utentes; v_id uuid; v_consulta uuid; v_token uuid; v_membro uuid;
begin
  select * into e from public.espacos where slug = lower(p_slug) and marcacao_online and tipo = 'clinica';
  if not found then raise exception 'Marcação online indisponível'; end if;
  select ut.* into u from public.utente_contas uc join public.utentes ut on ut.id = uc.utente_id
  where uc.user_id = auth.uid() and ut.espaco_id = e.id;
  if not found then raise exception 'A sua conta não está ligada a esta clínica'; end if;
  select * into s from public.servicos where id = p_servico and espaco_id = e.id and ativo and online;
  if not found then raise exception 'Serviço indisponível'; end if;
  if (select count(*) from public.marcacoes_online where utente_id = u.id and estado = 'pendente') >= 3 then
    raise exception 'Demasiados pedidos. Contacte diretamente a clínica.';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_profissional::text));
  if not exists (select 1 from public.vagas_livres(e.id, p_profissional, s.duracao_min,
        (p_inicio at time zone 'Europe/Lisbon')::date, (p_inicio at time zone 'Europe/Lisbon')::date,
        e.marcacao_antecedencia_h) v where v.inicio = p_inicio)
     or not exists (select 1 from public.membros m where m.id = p_profissional and m.espaco_id = e.id and m.marcacao_online) then
    raise exception 'Esta vaga já não está disponível. Escolha outra.';
  end if;
  insert into public.marcacoes_online (espaco_id, servico_id, profissional_id, inicio, duracao_min, nome,
    email, telefone, nota, consentimento_em, utente_id)
  values (e.id, s.id, p_profissional, p_inicio, s.duracao_min, u.nome, u.email, u.telefone,
    nullif(trim(p_nota), ''), now(), u.id)
  returning id into v_id;
  if e.marcacao_auto then
    v_consulta := public.concretizar_marcacao(v_id, null);
    select confirmacao_token into v_token from public.consultas where id = v_consulta;
  end if;
  for v_membro in
    select m.id from public.membros m where m.espaco_id = e.id and m.estado = 'ativo'
      and (m.id = p_profissional or m.papel_admin is not null or m.funcao = 'administrativo')
  loop
    perform public.notificar_membro(v_membro, 'marcacao_online', u.id, coalesce(v_consulta, v_id),
      jsonb_build_object('inicio', p_inicio, 'nome', u.nome, 'auto', e.marcacao_auto, 'app', true));
  end loop;
  return jsonb_build_object('estado', case when e.marcacao_auto then 'marcada' else 'pendente' end,
                            'token', v_token);
end $$;
revoke execute on function public.marcar_app(text, uuid, uuid, timestamptz, text) from public, anon;

-- App: pedidos por aceitar (para mostrar «a aguardar confirmação da clínica»).
create or replace function public.meus_pedidos_app()
returns table (pedido_id uuid, espaco_nome text, profissional text, servico text, inicio timestamptz, estado text)
language sql stable security definer set search_path = public as $$
  select mo.id, e.nome, m.nome_exibicao, s.nome, mo.inicio, mo.estado
  from public.utente_contas uc
  join public.marcacoes_online mo on mo.utente_id = uc.utente_id
  join public.espacos e on e.id = mo.espaco_id
  join public.membros m on m.id = mo.profissional_id
  join public.servicos s on s.id = mo.servico_id
  where uc.user_id = auth.uid() and mo.estado in ('pendente', 'recusada') and mo.inicio > now()
  order by mo.inicio
$$;
revoke execute on function public.meus_pedidos_app() from public, anon;
