-- Consulta cancelada pela clínica: o utente é avisado por email (feito no servidor da app) e,
-- pela mesma ligação pessoal da consulta (/confirmar/<token>), pode escolher uma nova hora
-- entre as vagas livres, durante 30 dias. Quando é o utente a desmarcar («Não posso ir»),
-- nada disto se aplica.

alter table public.consultas add column if not exists cancelada_pela_clinica_em timestamptz;

-- Marca quando a consulta passa a cancelada sem ter sido o utente («não vem») a pedi-lo.
create or replace function public.consultas_marcar_cancelamento()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.estado = 'cancelada' and old.estado is distinct from 'cancelada'
     and new.confirmacao is distinct from 'nao_vem' then
    new.cancelada_pela_clinica_em := now();
  elsif new.estado <> 'cancelada' then
    new.cancelada_pela_clinica_em := null;
  end if;
  return new;
end $$;
drop trigger if exists consultas_marcar_cancelamento on public.consultas;
create trigger consultas_marcar_cancelamento before update of estado on public.consultas
  for each row execute function public.consultas_marcar_cancelamento();

-- Pode o utente escolher nova hora para esta consulta cancelada pela clínica?
create or replace function public.pode_utente_remarcar(c public.consultas)
returns boolean language sql stable security definer set search_path = public as $$
  select c.estado = 'cancelada'
     and c.cancelada_pela_clinica_em is not null
     and c.cancelada_pela_clinica_em > now() - interval '30 days'
     and exists (select 1 from public.horarios h where h.membro_id = c.profissional_id)
$$;
revoke execute on function public.pode_utente_remarcar(public.consultas) from public, anon, authenticated;

create or replace function public.consulta_por_token(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'inicio', c.inicio, 'duracao_min', c.duracao_min, 'tipo', c.tipo, 'estado', c.estado,
    'confirmacao', c.confirmacao, 'passou', c.inicio < now(),
    'utente', split_part(trim(u.nome), ' ', 1), 'espaco', e.nome, 'profissional', m.nome_exibicao,
    'pode_alterar', public.pode_utente_alterar(c), 'alterar_ate_h', e.alteracao_ate_h,
    'cancelada_pela_clinica', c.cancelada_pela_clinica_em is not null,
    'pode_remarcar', public.pode_utente_remarcar(c))
  from public.consultas c
  join public.utentes u on u.id = c.utente_id
  join public.espacos e on e.id = c.espaco_id
  join public.membros m on m.id = c.profissional_id
  where c.confirmacao_token = p_token
$$;

create or replace function public.vagas_por_token(p_token uuid, p_de date, p_ate date)
returns setof timestamptz language plpgsql stable security definer set search_path = public as $$
declare c public.consultas; e public.espacos;
begin
  select * into c from public.consultas where confirmacao_token = p_token;
  if not found or not (public.pode_utente_alterar(c) or public.pode_utente_remarcar(c)) then return; end if;
  select * into e from public.espacos where id = c.espaco_id;
  return query
    select v.inicio from public.vagas_livres(c.espaco_id, c.profissional_id, c.duracao_min,
      greatest(p_de, current_date), least(p_ate, p_de + 31, current_date + greatest(e.marcacao_dias, 60)),
      greatest(e.marcacao_antecedencia_h, e.alteracao_ate_h)) v
    where v.inicio <> c.inicio or c.estado = 'cancelada';
end $$;

create or replace function public.reagendar_por_token(p_token uuid, p_inicio timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.consultas; e public.espacos; v_membro uuid; v_remarcar boolean;
begin
  select * into c from public.consultas where confirmacao_token = p_token for update;
  if not found then raise exception 'Ligação inválida'; end if;
  v_remarcar := public.pode_utente_remarcar(c);
  if not (public.pode_utente_alterar(c) or v_remarcar) then
    raise exception 'Esta consulta já não pode ser alterada por aqui. Contacte o consultório.';
  end if;
  select * into e from public.espacos where id = c.espaco_id;
  perform pg_advisory_xact_lock(hashtext(c.profissional_id::text));
  if not exists (select 1 from public.vagas_livres(c.espaco_id, c.profissional_id, c.duracao_min,
        (p_inicio at time zone 'Europe/Lisbon')::date, (p_inicio at time zone 'Europe/Lisbon')::date,
        greatest(e.marcacao_antecedencia_h, e.alteracao_ate_h)) v where v.inicio = p_inicio) then
    raise exception 'Esta vaga já não está disponível. Escolha outra.';
  end if;
  if v_remarcar then
    -- A consulta volta a ficar marcada, na hora escolhida pelo utente (já confirmada por ele).
    update public.consultas
       set inicio = p_inicio, estado = 'agendada', confirmacao = 'confirmada', confirmacao_em = now()
     where id = c.id;
  else
    update public.consultas set inicio = p_inicio where id = c.id;
  end if;
  for v_membro in
    select m.id from public.membros m where m.espaco_id = c.espaco_id and m.estado = 'ativo'
      and (m.id = c.profissional_id or m.papel_admin is not null or m.funcao = 'administrativo')
  loop
    perform public.notificar_membro(v_membro, 'consulta_alterada', c.utente_id, c.id,
      jsonb_build_object('de', c.inicio, 'inicio', p_inicio, 'remarcada', v_remarcar));
  end loop;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (c.espaco_id, auth.uid(), case when v_remarcar then 'consulta_remarcada_utente' else 'consulta_alterada_utente' end,
          c.id::text, jsonb_build_object('de', c.inicio, 'para', p_inicio));
  return public.consulta_por_token(p_token);
end $$;

-- Dados para o email de cancelamento (só o servidor da app chama, com a chave de serviço).
create or replace function public.dados_email_cancelamento(p_consulta uuid)
returns table (email text, utente_nome text, espaco_nome text, profissional_nome text,
  inicio timestamptz, tipo text, token uuid, pode_remarcar boolean)
language sql stable security definer set search_path = public as $$
  select u.email, u.nome, e.nome, m.nome_exibicao, c.inicio, c.tipo, c.confirmacao_token,
         public.pode_utente_remarcar(c)
  from public.consultas c
  join public.utentes u on u.id = c.utente_id
  join public.espacos e on e.id = c.espaco_id
  join public.membros m on m.id = c.profissional_id
  where c.id = p_consulta and c.estado = 'cancelada' and c.cancelada_pela_clinica_em is not null
    and u.email is not null
$$;
revoke execute on function public.dados_email_cancelamento(uuid) from public, anon, authenticated;

-- App do utente: as consultas passam a dizer se foram canceladas pelo consultório (e quando) e
-- se o utente pode escolher nova hora, para a app mostrar um aviso «Consulta cancelada» com
-- «Escolher nova hora» (abre /confirmar/<token>?r=remarcar ou o mesmo seletor na app).
drop function if exists public.minhas_consultas_app();
create function public.minhas_consultas_app()
returns table (
  consulta_id uuid, espaco_nome text, espaco_slug text, profissional text, inicio timestamptz,
  duracao_min int, tipo text, estado text, confirmacao text, video_link text, token uuid,
  pode_alterar boolean, pode_cancelar boolean,
  cancelada_pela_clinica_em timestamptz, pode_remarcar boolean
) language sql stable security definer set search_path = public as $$
  select c.id, e.nome, case when e.marcacao_online then e.slug end, m.nome_exibicao, c.inicio,
         c.duracao_min, c.tipo, c.estado, c.confirmacao,
         case when c.tipo = 'video' and c.estado = 'agendada' then c.video_link end,
         c.confirmacao_token, public.pode_utente_alterar(c),
         c.estado = 'agendada' and c.inicio > now(),
         c.cancelada_pela_clinica_em, public.pode_utente_remarcar(c)
  from public.utente_contas uc
  join public.consultas c on c.utente_id = uc.utente_id
  join public.espacos e on e.id = c.espaco_id
  join public.membros m on m.id = c.profissional_id
  where uc.user_id = auth.uid()
    and c.inicio > now() - interval '365 days'
  order by c.inicio desc
$$;
revoke execute on function public.minhas_consultas_app() from public, anon;
grant execute on function public.minhas_consultas_app() to authenticated;
