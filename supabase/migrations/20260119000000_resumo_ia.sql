-- Resumo antes da consulta, gerado por IA (Claude, da Anthropic).
--
-- Desligado por omissão: a administração do espaço liga-o em Definições, depois de ler o aviso.
-- Os dados enviados são os que o profissional já vê, sem nome nem contactos do utente; o resumo
-- não é guardado. Cada utilização fica na auditoria (sem conteúdo).

alter table public.espacos add column if not exists ia_resumo boolean not null default false;
alter table public.espacos add column if not exists ia_resumo_ligado_por uuid references auth.users(id);
alter table public.espacos add column if not exists ia_resumo_ligado_em timestamptz;

-- Só a administração liga ou desliga, e fica registado quem e quando.
create or replace function public.definir_ia_resumo(p_espaco uuid, p_ligar boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin(p_espaco) then raise exception 'Só a administração pode alterar esta opção'; end if;
  update public.espacos
  set ia_resumo = p_ligar,
      ia_resumo_ligado_por = case when p_ligar then auth.uid() else ia_resumo_ligado_por end,
      ia_resumo_ligado_em = case when p_ligar then now() else ia_resumo_ligado_em end
  where id = p_espaco;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (p_espaco, auth.uid(), case when p_ligar then 'ia_resumo_ligado' else 'ia_resumo_desligado' end, p_espaco::text, null);
end $$;
revoke execute on function public.definir_ia_resumo(uuid, boolean) from public, anon;

-- Chamada antes de gerar: confirma que a opção está ligada e que quem pede segue o utente.
create or replace function public.registar_resumo_ia(p_utente uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_espaco uuid;
begin
  select u.espaco_id into v_espaco from public.utentes u where u.id = p_utente;
  if v_espaco is null or not public.clinico_que_segue(v_espaco, p_utente) then
    raise exception 'Sem acesso';
  end if;
  if not (select e.ia_resumo from public.espacos e where e.id = v_espaco) then
    raise exception 'Resumo por IA desligado neste espaço';
  end if;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (v_espaco, auth.uid(), 'resumo_ia_gerado', p_utente::text, null);
end $$;
revoke execute on function public.registar_resumo_ia(uuid) from public, anon;
