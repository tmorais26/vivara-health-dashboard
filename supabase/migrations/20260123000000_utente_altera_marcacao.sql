-- Agendamento bidirecional: o utente também altera a data/hora da consulta (pela ligação pessoal
-- ou pela app), escolhendo entre as vagas livres, até X horas antes (definido pela clínica).
-- A clínica é avisada. A app do utente passa a ver as suas consultas.

alter table public.espacos add column if not exists alteracao_ate_h int not null default 24
  check (alteracao_ate_h between 0 and 168);

alter table public.notificacoes drop constraint if exists notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'consulta', 'analise', 'exame', 'mensagem', 'exportacao_pedido', 'exportacao_decisao', 'membro',
  'agenda_hoje', 'consulta_por_fechar', 'exame_atrasado', 'medicacao_fim', 'partilha',
  'consulta_desmarcada', 'utente_chegou', 'marcacao_online', 'consulta_alterada'));

-- Pode o utente alterar esta consulta? (agendada, presencial ou vídeo, com horário do profissional
-- e ainda fora do limite de antecedência da clínica)
create or replace function public.pode_utente_alterar(c public.consultas)
returns boolean language sql stable security definer set search_path = public as $$
  select c.estado = 'agendada' and c.presenca is null
     and c.inicio > now() + make_interval(hours => (select e.alteracao_ate_h from public.espacos e where e.id = c.espaco_id))
     and exists (select 1 from public.horarios h where h.membro_id = c.profissional_id)
$$;
revoke execute on function public.pode_utente_alterar(public.consultas) from public, anon, authenticated;

-- A página da ligação passa a dizer se é possível alterar e até quando.
create or replace function public.consulta_por_token(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'inicio', c.inicio, 'duracao_min', c.duracao_min, 'tipo', c.tipo, 'estado', c.estado,
    'confirmacao', c.confirmacao, 'passou', c.inicio < now(),
    'utente', split_part(trim(u.nome), ' ', 1), 'espaco', e.nome, 'profissional', m.nome_exibicao,
    'pode_alterar', public.pode_utente_alterar(c), 'alterar_ate_h', e.alteracao_ate_h)
  from public.consultas c
  join public.utentes u on u.id = c.utente_id
  join public.espacos e on e.id = c.espaco_id
  join public.membros m on m.id = c.profissional_id
  where c.confirmacao_token = p_token
$$;
revoke execute on function public.consulta_por_token(uuid) from public;
grant execute on function public.consulta_por_token(uuid) to anon, authenticated;

-- Vagas para mudar esta consulta (mesmo profissional e duração), a partir da ligação.
create or replace function public.vagas_por_token(p_token uuid, p_de date, p_ate date)
returns setof timestamptz language plpgsql stable security definer set search_path = public as $$
declare c public.consultas; e public.espacos;
begin
  select * into c from public.consultas where confirmacao_token = p_token;
  if not found or not public.pode_utente_alterar(c) then return; end if;
  select * into e from public.espacos where id = c.espaco_id;
  return query
    select v.inicio from public.vagas_livres(c.espaco_id, c.profissional_id, c.duracao_min,
      greatest(p_de, current_date), least(p_ate, p_de + 31, current_date + greatest(e.marcacao_dias, 60)),
      greatest(e.marcacao_antecedencia_h, e.alteracao_ate_h)) v
    where v.inicio <> c.inicio;
end $$;
revoke execute on function public.vagas_por_token(uuid, date, date) from public;
grant execute on function public.vagas_por_token(uuid, date, date) to anon, authenticated;

create or replace function public.reagendar_por_token(p_token uuid, p_inicio timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.consultas; e public.espacos; v_membro uuid;
begin
  select * into c from public.consultas where confirmacao_token = p_token for update;
  if not found then raise exception 'Ligação inválida'; end if;
  if not public.pode_utente_alterar(c) then
    raise exception 'Esta consulta já não pode ser alterada por aqui. Contacte o consultório.';
  end if;
  select * into e from public.espacos where id = c.espaco_id;
  perform pg_advisory_xact_lock(hashtext(c.profissional_id::text));
  if not exists (select 1 from public.vagas_livres(c.espaco_id, c.profissional_id, c.duracao_min,
        (p_inicio at time zone 'Europe/Lisbon')::date, (p_inicio at time zone 'Europe/Lisbon')::date,
        greatest(e.marcacao_antecedencia_h, e.alteracao_ate_h)) v where v.inicio = p_inicio) then
    raise exception 'Esta vaga já não está disponível. Escolha outra.';
  end if;
  update public.consultas set inicio = p_inicio where id = c.id;
  for v_membro in
    select m.id from public.membros m where m.espaco_id = c.espaco_id and m.estado = 'ativo'
      and (m.id = c.profissional_id or m.papel_admin is not null or m.funcao = 'administrativo')
  loop
    perform public.notificar_membro(v_membro, 'consulta_alterada', c.utente_id, c.id,
      jsonb_build_object('de', c.inicio, 'inicio', p_inicio));
  end loop;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (c.espaco_id, auth.uid(), 'consulta_alterada_utente', c.id::text,
          jsonb_build_object('de', c.inicio, 'para', p_inicio));
  return public.consulta_por_token(p_token);
end $$;
revoke execute on function public.reagendar_por_token(uuid, timestamptz) from public;
grant execute on function public.reagendar_por_token(uuid, timestamptz) to anon, authenticated;

-- App do utente: as suas consultas (de todos os espaços onde a conta está ligada). O token permite
-- à app usar as mesmas funções de confirmar, desmarcar e alterar.
create or replace function public.minhas_consultas_app()
returns table (
  consulta_id uuid, espaco_nome text, espaco_slug text, profissional text, inicio timestamptz,
  duracao_min int, tipo text, estado text, confirmacao text, video_link text, token uuid,
  pode_alterar boolean, pode_cancelar boolean
) language sql stable security definer set search_path = public as $$
  select c.id, e.nome, case when e.marcacao_online then e.slug end, m.nome_exibicao, c.inicio,
         c.duracao_min, c.tipo, c.estado, c.confirmacao,
         case when c.tipo = 'video' and c.estado = 'agendada' then c.video_link end,
         c.confirmacao_token, public.pode_utente_alterar(c),
         c.estado = 'agendada' and c.inicio > now()
  from public.utente_contas uc
  join public.consultas c on c.utente_id = uc.utente_id
  join public.espacos e on e.id = c.espaco_id
  join public.membros m on m.id = c.profissional_id
  where uc.user_id = auth.uid()
    and c.inicio > now() - interval '365 days'
  order by c.inicio desc
$$;
revoke execute on function public.minhas_consultas_app() from public, anon;
