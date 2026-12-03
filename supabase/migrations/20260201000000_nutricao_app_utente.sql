-- Funções da validação das orientações nutricionais (app do utente ↔ profissional), já existentes
-- em produção e criadas fora deste repositório. Ficam aqui para a base poder ser recriada do zero.
-- Em produção só substituem cada função pela mesma definição.

create or replace function public.e_profissional_do_utente(p_prof uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.recomendacoes r
    where r.convidante_id = p_prof and r.convidado_id = p_user
      and r.convidante_tipo = 'profissional' and coalesce(r.estado, '') <> 'anulado'
  ) or exists (
    select 1 from public.convites_app c where c.convidante_id = p_prof and c.usado_por = p_user
  )
$$;

create or replace function public.tem_profissional_ligado(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.recomendacoes r
    where r.convidado_id = p_user and r.convidante_tipo = 'profissional' and coalesce(r.estado, '') <> 'anulado'
  ) or exists (select 1 from public.convites_app c where c.usado_por = p_user)
$$;

create or replace function public.fila_validacao_nutricao()
returns table (pedido_id uuid, orientacao_id uuid, utente_user_id uuid, utente_nome text, portal_utente_id uuid,
  versao integer, estado text, pedido_em timestamptz, gerado_em timestamptz, entrada jsonb, conteudo jsonb, lang text)
language sql stable security definer set search_path = public as $$
  select p.id, o.id, o.user_id, pr.full_name,
         (select c.utente_id from public.convites_app c where c.usado_por = o.user_id and c.convidante_id = auth.uid() limit 1),
         o.versao, o.estado, p.pedido_em, o.gerado_em, o.entrada, o.conteudo, o.lang
  from public.pedidos_validacao_nutricao p
  join public.orientacoes_nutricionais o on o.id = p.orientacao_id
  left join public.profiles pr on pr.id = o.user_id
  where p.estado = 'pendente'
    and auth.uid() is not null
    and public.e_profissional_do_utente(auth.uid(), o.user_id)
  order by p.pedido_em
$$;

create or replace function public.pedir_validacao_nutricao(p_orientacao uuid)
returns text language plpgsql security definer set search_path = public as $$
declare o public.orientacoes_nutricionais%rowtype;
begin
  if auth.uid() is null then raise exception 'Sem sessão'; end if;
  select * into o from public.orientacoes_nutricionais where id = p_orientacao for update;
  if o.id is null or o.user_id <> auth.uid() then return 'nao_encontrada'; end if;
  if o.estado = 'validado' then return 'ja_validada'; end if;
  if exists (select 1 from public.pedidos_validacao_nutricao where orientacao_id = o.id and estado = 'pendente') then return 'ja_pedido'; end if;
  if not public.tem_profissional_ligado(auth.uid()) then return 'sem_profissional'; end if;
  insert into public.pedidos_validacao_nutricao (orientacao_id, user_id) values (o.id, o.user_id);
  if o.estado = 'gerado' then
    update public.orientacoes_nutricionais set estado = 'em_validacao' where id = o.id;
  end if;
  insert into public.orientacoes_auditoria (orientacao_id, user_id, ator_id, acao) values (o.id, o.user_id, auth.uid(), 'validacao_pedida');
  return 'ok';
end $$;

create or replace function public.validar_orientacao_nutricional(p_orientacao uuid, p_conteudo jsonb, p_observacao text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  o public.orientacoes_nutricionais%rowtype;
  v_nome text;
  v_editado boolean;
begin
  if auth.uid() is null then raise exception 'Sem sessão'; end if;
  select * into o from public.orientacoes_nutricionais where id = p_orientacao for update;
  if o.id is null then return 'nao_encontrada'; end if;
  if not public.e_profissional_do_utente(auth.uid(), o.user_id) then return 'sem_permissao'; end if;
  if not exists (select 1 from public.pedidos_validacao_nutricao where orientacao_id = o.id and estado = 'pendente') then return 'sem_pedido'; end if;
  if p_conteudo is null or coalesce(jsonb_typeof(p_conteudo -> 'itens'), '') <> 'array' then
    return 'conteudo_invalido';
  end if;
  if jsonb_array_length(p_conteudo -> 'itens') = 0 or jsonb_array_length(p_conteudo -> 'itens') > 20 then
    return 'conteudo_invalido';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_conteudo -> 'itens') it
    where coalesce(it ->> 'tipo', '') not in ('privilegiar', 'reduzir')
       or coalesce(length(trim(it ->> 'alimento')), 0) = 0
       or coalesce(length(it ->> 'alimento'), 0) > 120
       or coalesce(length(it ->> 'porque'), 0) > 500
  ) then
    return 'conteudo_invalido';
  end if;

  select coalesce(
    (select nome from public.medico_perfis where user_id = auth.uid()),
    (select nome_exibicao from public.membros where user_id = auth.uid() order by criado_em limit 1),
    (select full_name from public.profiles where id = auth.uid())
  ) into v_nome;
  v_editado := p_conteudo is distinct from o.conteudo;

  update public.orientacoes_nutricionais
     set estado = 'validado', conteudo_validado = p_conteudo, editado = v_editado,
         observacao = nullif(trim(coalesce(p_observacao, '')), ''),
         validado_por = auth.uid(), validado_por_nome = v_nome, validado_em = now()
   where id = o.id;
  update public.pedidos_validacao_nutricao
     set estado = 'concluido', concluido_em = now(), concluido_por = auth.uid()
   where orientacao_id = o.id and estado = 'pendente';
  insert into public.orientacoes_auditoria (orientacao_id, user_id, ator_id, acao, detalhe)
    values (o.id, o.user_id, auth.uid(), case when v_editado then 'editado' else 'validado' end,
            jsonb_build_object('validado_por_nome', v_nome));
  return 'ok';
end $$;
