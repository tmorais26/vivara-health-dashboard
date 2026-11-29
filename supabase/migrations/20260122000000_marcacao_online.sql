-- Marcação online pelo utente.
--
-- Cada espaço pode ter uma página pública (/marcar/<endereço>) com os serviços e profissionais que
-- escolher. O utente vê as vagas livres (horários − ausências − consultas) e marca. Conforme a
-- opção do espaço, a consulta fica logo marcada ou fica como pedido para a receção aceitar.
-- A página só mostra nome do espaço, serviços (nome, duração, preço) e nome dos profissionais.

alter table public.espacos add column if not exists marcacao_online boolean not null default false;
alter table public.espacos add column if not exists slug text unique
  check (slug is null or slug ~ '^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$');
alter table public.espacos add column if not exists marcacao_auto boolean not null default false;
alter table public.espacos add column if not exists marcacao_antecedencia_h int not null default 12
  check (marcacao_antecedencia_h between 0 and 168);
alter table public.espacos add column if not exists marcacao_dias int not null default 60
  check (marcacao_dias between 1 and 180);
alter table public.espacos add column if not exists marcacao_mensagem text check (length(marcacao_mensagem) <= 500);

alter table public.servicos add column if not exists online boolean not null default false;
alter table public.membros add column if not exists marcacao_online boolean not null default false;

-- Pedidos feitos na página pública.
create table public.marcacoes_online (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  servico_id uuid not null references public.servicos(id) on delete cascade,
  profissional_id uuid not null references public.membros(id) on delete cascade,
  inicio timestamptz not null,
  duracao_min int not null,
  nome text not null check (length(trim(nome)) between 2 and 120),
  email text check (email is null or (email ~ '^\S+@\S+\.\S+$' and length(email) <= 200)),
  telefone text not null check (telefone ~ '^[0-9 +()-]{9,20}$'),
  data_nascimento date,
  nota text check (length(nota) <= 500),
  consentimento_em timestamptz not null,
  estado text not null default 'pendente' check (estado in ('pendente', 'aceite', 'recusada', 'cancelada')),
  consulta_id uuid references public.consultas(id) on delete set null,
  utente_id uuid references public.utentes(id) on delete set null,
  decidido_por uuid references public.membros(id),
  decidido_em timestamptz,
  criado_em timestamptz not null default now()
);
create index on public.marcacoes_online (espaco_id, estado, inicio);
alter table public.marcacoes_online enable row level security;
-- A receção e o profissional escolhido veem; quem decide é a receção ou o próprio profissional.
create policy marconline_ler on public.marcacoes_online for select to authenticated
  using (public.e_rececao(espaco_id) or profissional_id = (public.meu_membro(espaco_id)).id);

alter table public.notificacoes drop constraint if exists notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'consulta', 'analise', 'exame', 'mensagem', 'exportacao_pedido', 'exportacao_decisao', 'membro',
  'agenda_hoje', 'consulta_por_fechar', 'exame_atrasado', 'medicacao_fim', 'partilha',
  'consulta_desmarcada', 'utente_chegou', 'marcacao_online'));

-- Vagas livres de um profissional entre duas datas (para um serviço), em passos de 15 minutos.
create or replace function public.vagas_livres(p_espaco uuid, p_profissional uuid, p_duracao int,
                                                p_de date, p_ate date, p_antecedencia_h int)
returns table (inicio timestamptz)
language sql stable security definer set search_path = public as $$
  with dias as (
    select d::date as dia from generate_series(p_de, p_ate, interval '1 day') d
  ), janelas as (
    select (dias.dia + h.inicio) at time zone 'Europe/Lisbon' as de,
           (dias.dia + h.fim) at time zone 'Europe/Lisbon' as ate
    from dias join public.horarios h
      on h.membro_id = p_profissional and h.espaco_id = p_espaco
     and h.dia_semana = extract(isodow from dias.dia)::int
  ), candidatos as (
    select generate_series(j.de, j.ate - make_interval(mins => p_duracao), interval '15 minutes') as inicio
    from janelas j
  )
  select c.inicio from candidatos c
  where c.inicio >= now() + make_interval(hours => p_antecedencia_h)
    and not exists (select 1 from public.ausencias a where a.membro_id = p_profissional
                    and a.de < c.inicio + make_interval(mins => p_duracao) and a.ate > c.inicio)
    and not exists (select 1 from public.consultas x where x.profissional_id = p_profissional
                    and x.estado in ('agendada', 'realizada')
                    and x.inicio < c.inicio + make_interval(mins => p_duracao)
                    and x.inicio + make_interval(mins => x.duracao_min) > c.inicio)
    and not exists (select 1 from public.marcacoes_online m where m.profissional_id = p_profissional
                    and m.estado = 'pendente'
                    and m.inicio < c.inicio + make_interval(mins => p_duracao)
                    and m.inicio + make_interval(mins => m.duracao_min) > c.inicio)
  order by 1
$$;
revoke execute on function public.vagas_livres(uuid, uuid, int, date, date, int) from public, anon, authenticated;

-- Dados públicos da página de marcação.
create or replace function public.pagina_marcacao(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'espaco', e.nome, 'tipo', e.tipo, 'mensagem', e.marcacao_mensagem, 'auto', e.marcacao_auto,
    'dias', e.marcacao_dias,
    'servicos', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome,
        'duracao', s.duracao_min, 'preco', s.preco) order by s.nome)
      from public.servicos s where s.espaco_id = e.id and s.ativo and s.online), '[]'::jsonb),
    'profissionais', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome_exibicao,
        'profissao', m.profissao) order by m.nome_exibicao)
      from public.membros m where m.espaco_id = e.id and m.estado = 'ativo' and m.marcacao_online
        and m.funcao in ('medico', 'profissional')
        and exists (select 1 from public.horarios h where h.membro_id = m.id)), '[]'::jsonb))
  from public.espacos e
  where e.slug = lower(p_slug) and e.marcacao_online
$$;
revoke execute on function public.pagina_marcacao(text) from public;
grant execute on function public.pagina_marcacao(text) to anon, authenticated;

create or replace function public.vagas_online(p_slug text, p_servico uuid, p_profissional uuid, p_de date, p_ate date)
returns setof timestamptz language plpgsql stable security definer set search_path = public as $$
declare e public.espacos; s public.servicos;
begin
  select * into e from public.espacos where slug = lower(p_slug) and marcacao_online;
  if not found then return; end if;
  select * into s from public.servicos where id = p_servico and espaco_id = e.id and ativo and online;
  if not found then return; end if;
  if not exists (select 1 from public.membros m where m.id = p_profissional and m.espaco_id = e.id
                 and m.estado = 'ativo' and m.marcacao_online) then return; end if;
  return query select v.inicio from public.vagas_livres(e.id, p_profissional, s.duracao_min,
    greatest(p_de, current_date), least(p_ate, current_date + e.marcacao_dias, p_de + 31),
    e.marcacao_antecedencia_h) v;
end $$;
revoke execute on function public.vagas_online(text, uuid, uuid, date, date) from public;
grant execute on function public.vagas_online(text, uuid, uuid, date, date) to anon, authenticated;

-- Cria (ou reaproveita) o utente e marca a consulta. Usado na confirmação automática e ao aceitar.
create or replace function public.concretizar_marcacao(p_pedido uuid, p_por uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare m public.marcacoes_online; v_utente uuid; v_consulta uuid; v_preco numeric;
begin
  select * into m from public.marcacoes_online where id = p_pedido for update;
  if m.estado <> 'pendente' then raise exception 'Pedido já tratado'; end if;
  select u.id into v_utente from public.utentes u
  where u.espaco_id = m.espaco_id
    and ((m.email is not null and lower(u.email) = lower(m.email))
         or regexp_replace(coalesce(u.telefone, ''), '\D', '', 'g') = regexp_replace(m.telefone, '\D', '', 'g'))
  order by u.criado_em limit 1;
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

-- Pedido feito pelo utente na página pública.
create or replace function public.marcar_online(p_slug text, p_servico uuid, p_profissional uuid,
  p_inicio timestamptz, p_nome text, p_email text, p_telefone text, p_data_nascimento date,
  p_nota text, p_consentimento boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.espacos; s public.servicos; v_id uuid; v_consulta uuid; v_token uuid; v_membro uuid;
begin
  if not coalesce(p_consentimento, false) then raise exception 'É preciso aceitar o tratamento dos dados'; end if;
  select * into e from public.espacos where slug = lower(p_slug) and marcacao_online;
  if not found then raise exception 'Marcação online indisponível'; end if;
  select * into s from public.servicos where id = p_servico and espaco_id = e.id and ativo and online;
  if not found then raise exception 'Serviço indisponível'; end if;
  -- Limites contra abusos: 3 pedidos pendentes por telefone e 40 por hora no espaço.
  if (select count(*) from public.marcacoes_online where espaco_id = e.id and estado = 'pendente'
      and regexp_replace(telefone, '\D', '', 'g') = regexp_replace(p_telefone, '\D', '', 'g')) >= 3
     or (select count(*) from public.marcacoes_online where espaco_id = e.id and criado_em > now() - interval '1 hour') >= 40 then
    raise exception 'Demasiados pedidos. Contacte diretamente o consultório.';
  end if;
  -- A vaga tem de continuar livre (evita marcações simultâneas).
  perform pg_advisory_xact_lock(hashtext(p_profissional::text));
  if not exists (select 1 from public.vagas_livres(e.id, p_profissional, s.duracao_min,
        (p_inicio at time zone 'Europe/Lisbon')::date, (p_inicio at time zone 'Europe/Lisbon')::date,
        e.marcacao_antecedencia_h) v where v.inicio = p_inicio)
     or not exists (select 1 from public.membros m where m.id = p_profissional and m.espaco_id = e.id and m.marcacao_online) then
    raise exception 'Esta vaga já não está disponível. Escolha outra.';
  end if;
  insert into public.marcacoes_online (espaco_id, servico_id, profissional_id, inicio, duracao_min, nome,
    email, telefone, data_nascimento, nota, consentimento_em)
  values (e.id, s.id, p_profissional, p_inicio, s.duracao_min, trim(p_nome), nullif(trim(p_email), ''),
    trim(p_telefone), p_data_nascimento, nullif(trim(p_nota), ''), now())
  returning id into v_id;

  if e.marcacao_auto then
    v_consulta := public.concretizar_marcacao(v_id, null);
    select confirmacao_token into v_token from public.consultas where id = v_consulta;
  end if;

  -- Avisa o profissional e a receção.
  for v_membro in
    select m.id from public.membros m where m.espaco_id = e.id and m.estado = 'ativo'
      and (m.id = p_profissional or m.papel_admin is not null or m.funcao = 'administrativo')
  loop
    perform public.notificar_membro(v_membro, 'marcacao_online', null, coalesce(v_consulta, v_id),
      jsonb_build_object('inicio', p_inicio, 'nome', trim(p_nome), 'auto', e.marcacao_auto));
  end loop;
  return jsonb_build_object('estado', case when e.marcacao_auto then 'marcada' else 'pendente' end,
                            'token', v_token);
end $$;
revoke execute on function public.marcar_online(text, uuid, uuid, timestamptz, text, text, text, date, text, boolean) from public;
grant execute on function public.marcar_online(text, uuid, uuid, timestamptz, text, text, text, date, text, boolean) to anon, authenticated;

-- A receção (ou o profissional) aceita ou recusa um pedido.
create or replace function public.decidir_marcacao(p_pedido uuid, p_aceitar boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare m public.marcacoes_online; v_eu uuid;
begin
  select * into m from public.marcacoes_online where id = p_pedido;
  if not found then raise exception 'Pedido inexistente'; end if;
  v_eu := (public.meu_membro(m.espaco_id)).id;
  if not (public.e_rececao(m.espaco_id) or m.profissional_id = v_eu) then raise exception 'Sem acesso'; end if;
  if p_aceitar then
    return public.concretizar_marcacao(p_pedido, v_eu);
  end if;
  update public.marcacoes_online set estado = 'recusada', decidido_por = v_eu, decidido_em = now()
  where id = p_pedido and estado = 'pendente';
  return null;
end $$;
revoke execute on function public.decidir_marcacao(uuid, boolean) from public, anon;

-- Cada profissional (ou a administração) decide se aparece na marcação online.
create or replace function public.definir_marcacao_membro(p_membro uuid, p_ligar boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_espaco uuid;
begin
  select espaco_id into v_espaco from public.membros where id = p_membro;
  if v_espaco is null or not (public.e_admin(v_espaco)
       or exists (select 1 from public.membros m where m.id = p_membro and m.user_id = auth.uid())) then
    raise exception 'Sem acesso';
  end if;
  update public.membros set marcacao_online = p_ligar where id = p_membro;
end $$;
revoke execute on function public.definir_marcacao_membro(uuid, boolean) from public, anon;
