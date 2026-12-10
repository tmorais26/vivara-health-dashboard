-- Quem pode marcar pela app do utente: cada clínica escolhe (decisão no servidor).
-- - qualquer: qualquer profissional com marcação online (comportamento anterior);
-- - meu_medico: só com profissionais que seguem o utente (seguimentos);
-- - primeira_livre: sem consultas realizadas/marcadas na clínica vale «qualquer»; depois «meu_medico».
-- Só afeta a marcação feita pelo utente na app. O portal marca tudo; a página pública
-- /marcar/<slug> (marcar_online, sem sessão) não muda.

alter table public.espacos add column if not exists marcacao_regra text not null default 'qualquer'
  check (marcacao_regra in ('qualquer', 'meu_medico', 'primeira_livre'));

-- Profissionais de saúde ativos que seguem o utente.
create or replace function public.medicos_do_utente(p_utente uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select m.id from public.seguimentos sg join public.membros m on m.id = sg.membro_id
  where sg.utente_id = p_utente and m.funcao in ('medico', 'profissional') and m.estado = 'ativo'
$$;
revoke execute on function public.medicos_do_utente(uuid) from public, anon, authenticated;

-- Regra efetiva para um utente: 'qualquer' ou 'meu_medico'.
create or replace function public.regra_marcacao_efetiva(p_utente uuid)
returns text language sql stable security definer set search_path = public as $$
  select case e.marcacao_regra
    when 'meu_medico' then 'meu_medico'
    when 'primeira_livre' then
      case when exists (select 1 from public.consultas c where c.utente_id = u.id
                          and c.estado in ('realizada', 'agendada'))
           then 'meu_medico' else 'qualquer' end
    else 'qualquer' end
  from public.utentes u join public.espacos e on e.id = u.espaco_id
  where u.id = p_utente
$$;
revoke execute on function public.regra_marcacao_efetiva(uuid) from public, anon, authenticated;

-- Dados da página de marcação. Sem sessão (ou sem ligação a esta clínica): como antes.
-- Com sessão de um utente desta clínica: profissionais filtrados pela regra, mais 'regra' e 'bloqueio'.
create or replace function public.pagina_marcacao(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare e public.espacos; v_utente uuid; v_efetiva text; v_medicos uuid[]; r jsonb;
begin
  select * into e from public.espacos where slug = lower(p_slug) and marcacao_online;
  if not found then return null; end if;
  if auth.uid() is not null then
    select ut.id into v_utente from public.utente_contas uc join public.utentes ut on ut.id = uc.utente_id
    where uc.user_id = auth.uid() and ut.espaco_id = e.id
    limit 1;
  end if;
  if v_utente is not null then
    v_efetiva := public.regra_marcacao_efetiva(v_utente);
    select array_agg(x) into v_medicos from public.medicos_do_utente(v_utente) x;
  end if;
  r := jsonb_build_object(
    'espaco', e.nome, 'tipo', e.tipo, 'mensagem', e.marcacao_mensagem, 'auto', e.marcacao_auto,
    'dias', e.marcacao_dias,
    'servicos', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome,
        'duracao', s.duracao_min, 'preco', s.preco) order by s.nome)
      from public.servicos s where s.espaco_id = e.id and s.ativo and s.online), '[]'::jsonb),
    'profissionais', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome_exibicao,
        'profissao', m.profissao) order by m.nome_exibicao)
      from public.membros m where m.espaco_id = e.id and m.estado = 'ativo' and m.marcacao_online
        and m.funcao in ('medico', 'profissional')
        and exists (select 1 from public.horarios h where h.membro_id = m.id)
        and (v_efetiva is distinct from 'meu_medico' or m.id = any(coalesce(v_medicos, '{}')))), '[]'::jsonb));
  if v_utente is not null then
    r := r || jsonb_build_object('regra', e.marcacao_regra,
      'bloqueio', case when v_efetiva = 'meu_medico' and coalesce(cardinality(v_medicos), 0) = 0
                       then 'sem_medico' end);
  end if;
  return r;
end $$;
revoke execute on function public.pagina_marcacao(text) from public;
grant execute on function public.pagina_marcacao(text) to anon, authenticated;

-- App: marcar como utente já identificado. Igual ao anterior, mais a regra da clínica.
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
  -- Regra da clínica (as mensagens são reconhecidas pela app; não alterar o texto).
  if public.regra_marcacao_efetiva(u.id) = 'meu_medico' then
    if not exists (select 1 from public.medicos_do_utente(u.id)) then
      raise exception 'Para a primeira consulta, contacte a clínica.';
    end if;
    if not exists (select 1 from public.medicos_do_utente(u.id) x where x = p_profissional) then
      raise exception 'Só pode marcar com o seu médico';
    end if;
  end if;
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

-- Portal (ficha do utente): pode marcar pela app?
create or replace function public.marcacao_app_utente(p_utente uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u public.utentes; e public.espacos; v_efetiva text; v_conta boolean; v_tem boolean;
begin
  select * into u from public.utentes where id = p_utente;
  if not found or not public.e_membro(u.espaco_id) then raise exception 'Sem acesso'; end if;
  select * into e from public.espacos where id = u.espaco_id;
  v_conta := exists (select 1 from public.utente_contas where utente_id = u.id);
  v_efetiva := public.regra_marcacao_efetiva(u.id);
  v_tem := exists (select 1 from public.medicos_do_utente(u.id));
  return jsonb_build_object(
    'regra', e.marcacao_regra,
    'efetiva', v_efetiva,
    'pode', e.tipo = 'clinica' and e.marcacao_online and v_conta and (v_efetiva = 'qualquer' or v_tem),
    'motivo', case
      when e.tipo <> 'clinica' or not e.marcacao_online then 'sem_marcacao_online'
      when not v_conta then 'sem_conta_app'
      when v_efetiva = 'meu_medico' and not v_tem then 'sem_medico'
    end);
end $$;
revoke execute on function public.marcacao_app_utente(uuid) from public, anon;
