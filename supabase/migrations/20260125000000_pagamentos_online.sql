-- Pagamentos online (Easypay): a regra é pagar depois da consulta, por ligação (MB WAY,
-- referência Multibanco ou cartão). Cada espaço usa a sua conta Easypay (o dinheiro vai direto
-- para a clínica/consultório). A chave da API fica cifrada no Vault e só o servidor a lê.
-- Um pagamento só é dado como pago depois de o servidor o confirmar junto da Easypay.

-- 1) Configuração por espaço
create table public.pagamentos_config (
  espaco_id uuid primary key references public.espacos(id) on delete cascade,
  ativo boolean not null default false,
  ambiente text not null default 'teste' check (ambiente in ('teste', 'producao')),
  account_id text check (account_id ~ '^[0-9a-fA-F-]{36}$'),
  api_key_id uuid,
  metodos text[] not null default '{mbw,mb,cc}' check (metodos <@ '{mbw,mb,cc}' and cardinality(metodos) > 0),
  validade_dias int not null default 7 check (validade_dias between 1 and 60),
  atualizado_em timestamptz not null default now()
);
alter table public.pagamentos_config enable row level security;
create policy pagconfig_ler on public.pagamentos_config for select to authenticated
  using (public.e_faturacao(espaco_id));

create or replace function public.definir_pagamentos_online(
  p_espaco uuid, p_ativo boolean, p_ambiente text, p_account_id text, p_api_key text,
  p_metodos text[], p_validade_dias int)
returns void language plpgsql security definer set search_path = public as $$
declare v_cfg public.pagamentos_config; v_key uuid;
begin
  if not public.e_admin(p_espaco) then raise exception 'Só a administração configura os pagamentos'; end if;
  select * into v_cfg from public.pagamentos_config where espaco_id = p_espaco;
  v_key := v_cfg.api_key_id;
  if nullif(trim(p_api_key), '') is not null then
    if trim(p_api_key) !~ '^[0-9a-fA-F-]{36}$' then raise exception 'Chave da API inválida'; end if;
    if v_key is null then
      v_key := vault.create_secret(trim(p_api_key), 'easypay_' || p_espaco::text, 'Chave Easypay do espaço');
    else
      perform vault.update_secret(v_key, trim(p_api_key));
    end if;
  end if;
  if p_ativo and (nullif(trim(p_account_id), '') is null or v_key is null) then
    raise exception 'Indique o Account ID e a chave da API antes de ligar';
  end if;
  insert into public.pagamentos_config (espaco_id, ativo, ambiente, account_id, api_key_id, metodos, validade_dias, atualizado_em)
  values (p_espaco, p_ativo, p_ambiente, nullif(trim(p_account_id), ''), v_key, p_metodos, p_validade_dias, now())
  on conflict (espaco_id) do update set ativo = excluded.ativo, ambiente = excluded.ambiente,
    account_id = excluded.account_id, api_key_id = excluded.api_key_id, metodos = excluded.metodos,
    validade_dias = excluded.validade_dias, atualizado_em = now();
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (p_espaco, auth.uid(), 'pagamentos_config', p_espaco::text,
          jsonb_build_object('ativo', p_ativo, 'ambiente', p_ambiente, 'chave_alterada', nullif(trim(p_api_key), '') is not null));
end $$;
revoke execute on function public.definir_pagamentos_online(uuid, boolean, text, text, text, text[], int) from public, anon;

-- Só o servidor (service_role) lê as credenciais.
create or replace function public.easypay_credenciais(p_espaco uuid)
returns table (ambiente text, account_id text, api_key text)
language sql stable security definer set search_path = public as $$
  select c.ambiente, c.account_id, s.decrypted_secret
  from public.pagamentos_config c
  join vault.decrypted_secrets s on s.id = c.api_key_id
  where c.espaco_id = p_espaco and c.ativo
$$;
revoke execute on function public.easypay_credenciais(uuid) from public, anon, authenticated;
grant execute on function public.easypay_credenciais(uuid) to service_role;

-- 2) Pagamentos registados: os online não passam pela caixa do balcão.
alter table public.pagamentos add column if not exists online boolean not null default false;
create or replace function public.tg_pagamento_caixa_aberta()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not new.online and exists (select 1 from public.caixas c where c.espaco_id = new.espaco_id
                                and c.dia = new.recebido_em and c.fechada_em is not null) then
    raise exception 'A caixa desse dia já foi fechada.';
  end if;
  return new;
end $$;
revoke execute on function public.tg_pagamento_caixa_aberta() from public, anon, authenticated;

-- 3) Pedidos de pagamento (a ligação que o utente recebe)
create table public.pedidos_pagamento (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  utente_id uuid not null references public.utentes(id) on delete cascade,
  consulta_id uuid references public.consultas(id) on delete set null,
  valor numeric(10, 2) not null check (valor > 0 and valor <= 10000),
  descricao text not null check (length(trim(descricao)) between 1 and 120),
  token uuid not null unique default gen_random_uuid(),
  estado text not null default 'pendente' check (estado in ('pendente', 'pago', 'cancelado')),
  metodo text check (metodo in ('mbw', 'mb', 'cc')),
  mb_entidade text, mb_referencia text, mb_expira timestamptz,
  pagamento_id uuid references public.pagamentos(id) on delete set null,
  criado_por uuid not null references public.membros(id),
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  pago_em timestamptz
);
create index on public.pedidos_pagamento (utente_id);
create index on public.pedidos_pagamento (espaco_id, estado);
alter table public.pedidos_pagamento enable row level security;
create trigger pedidos_pagamento_mesmo_espaco before insert or update on public.pedidos_pagamento
  for each row execute function public.tg_mesmo_espaco();
create policy pedpag_ler on public.pedidos_pagamento for select to authenticated using (public.e_faturacao(espaco_id));

-- Cada tentativa na Easypay (o utente pode tentar MB WAY e depois Multibanco, por exemplo).
create table public.pagamentos_tentativas (
  easypay_id text primary key,
  pedido_id uuid not null references public.pedidos_pagamento(id) on delete cascade,
  metodo text not null check (metodo in ('mbw', 'mb', 'cc')),
  estado text not null default 'pendente' check (estado in ('pendente', 'pago', 'falhado', 'duplicado')),
  criado_em timestamptz not null default now()
);
create index on public.pagamentos_tentativas (pedido_id);
alter table public.pagamentos_tentativas enable row level security;
-- (sem políticas: só o servidor lhe acede)

alter table public.notificacoes drop constraint if exists notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'consulta', 'analise', 'exame', 'mensagem', 'exportacao_pedido', 'exportacao_decisao', 'membro',
  'agenda_hoje', 'consulta_por_fechar', 'exame_atrasado', 'medicacao_fim', 'partilha',
  'consulta_desmarcada', 'utente_chegou', 'marcacao_online', 'consulta_alterada', 'pagamento_online'));

create or replace function public.criar_pedido_pagamento(p_utente uuid, p_consulta uuid, p_valor numeric, p_descricao text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.utentes; cfg public.pagamentos_config; v_id uuid; v_token uuid;
begin
  select * into u from public.utentes where id = p_utente;
  if not found or not public.e_faturacao(u.espaco_id) then raise exception 'Sem acesso à faturação'; end if;
  select * into cfg from public.pagamentos_config where espaco_id = u.espaco_id and ativo;
  if not found then raise exception 'Os pagamentos online não estão configurados'; end if;
  if p_consulta is not null and not exists (select 1 from public.consultas where id = p_consulta and utente_id = p_utente) then
    raise exception 'Consulta inválida';
  end if;
  insert into public.pedidos_pagamento (espaco_id, utente_id, consulta_id, valor, descricao, criado_por, expira_em)
  values (u.espaco_id, p_utente, p_consulta, round(p_valor, 2), trim(p_descricao),
          (public.meu_membro(u.espaco_id)).id, now() + make_interval(days => cfg.validade_dias))
  returning id, token into v_id, v_token;
  return jsonb_build_object('id', v_id, 'token', v_token);
end $$;
revoke execute on function public.criar_pedido_pagamento(uuid, uuid, numeric, text) from public, anon;

create or replace function public.cancelar_pedido_pagamento(p_pedido uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p public.pedidos_pagamento;
begin
  select * into p from public.pedidos_pagamento where id = p_pedido for update;
  if not found or not public.e_faturacao(p.espaco_id) then raise exception 'Sem acesso'; end if;
  if p.estado <> 'pendente' then raise exception 'Este pedido já não está pendente'; end if;
  update public.pedidos_pagamento set estado = 'cancelado' where id = p_pedido;
end $$;
revoke execute on function public.cancelar_pedido_pagamento(uuid) from public, anon;

-- Página pública do pagamento (pela ligação).
create or replace function public.pedido_pagamento_por_token(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'espaco', e.nome, 'utente', split_part(trim(u.nome), ' ', 1), 'valor', p.valor, 'descricao', p.descricao,
    'estado', case when p.estado = 'pendente' and (p.expira_em < now() or c.ativo is not true) then 'expirado' else p.estado end,
    'metodo', p.metodo, 'mb_entidade', p.mb_entidade, 'mb_referencia', p.mb_referencia, 'mb_expira', p.mb_expira,
    'metodos', coalesce(c.metodos, '{}'), 'expira_em', p.expira_em, 'pago_em', p.pago_em,
    'teste', c.ambiente = 'teste')
  from public.pedidos_pagamento p
  join public.espacos e on e.id = p.espaco_id
  join public.utentes u on u.id = p.utente_id
  left join public.pagamentos_config c on c.espaco_id = p.espaco_id
  where p.token = p_token
$$;
revoke execute on function public.pedido_pagamento_por_token(uuid) from public;
grant execute on function public.pedido_pagamento_por_token(uuid) to anon, authenticated;

-- Servidor: regista uma tentativa criada na Easypay.
create or replace function public.registar_tentativa_pagamento(p_token uuid, p_easypay_id text, p_metodo text,
  p_entidade text, p_referencia text, p_mb_expira timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare p public.pedidos_pagamento;
begin
  select * into p from public.pedidos_pagamento where token = p_token for update;
  if not found or p.estado <> 'pendente' then raise exception 'Pedido indisponível'; end if;
  insert into public.pagamentos_tentativas (easypay_id, pedido_id, metodo) values (p_easypay_id, p.id, p_metodo);
  update public.pedidos_pagamento set metodo = p_metodo,
    mb_entidade = case when p_metodo = 'mb' then p_entidade else mb_entidade end,
    mb_referencia = case when p_metodo = 'mb' then p_referencia else mb_referencia end,
    mb_expira = case when p_metodo = 'mb' then p_mb_expira else mb_expira end
  where id = p.id;
end $$;
revoke execute on function public.registar_tentativa_pagamento(uuid, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.registar_tentativa_pagamento(uuid, text, text, text, text, timestamptz) to service_role;

-- Servidor: a Easypay confirmou (consultada pelo servidor) que a tentativa foi paga.
create or replace function public.confirmar_pagamento_online(p_easypay_id text, p_valor numeric)
returns text language plpgsql security definer set search_path = public as $$
declare t public.pagamentos_tentativas; p public.pedidos_pagamento; v_pag uuid; v_membro uuid;
begin
  select * into t from public.pagamentos_tentativas where easypay_id = p_easypay_id for update;
  if not found then return 'desconhecido'; end if;
  if t.estado <> 'pendente' then return 'ja_tratado'; end if;
  select * into p from public.pedidos_pagamento where id = t.pedido_id for update;
  if p.estado = 'pago' then
    -- pago duas vezes (ex.: MB WAY e Multibanco): fica assinalado para devolução
    update public.pagamentos_tentativas set estado = 'duplicado' where easypay_id = p_easypay_id;
    for v_membro in select m.id from public.membros m where m.espaco_id = p.espaco_id and m.estado = 'ativo'
      and (m.papel_admin is not null or m.funcao = 'administrativo') loop
      perform public.notificar_membro(v_membro, 'pagamento_online', p.utente_id, p.id,
        jsonb_build_object('valor', p_valor, 'duplicado', true));
    end loop;
    return 'duplicado';
  end if;
  insert into public.pagamentos (espaco_id, utente_id, consulta_id, registado_por, valor, metodo, recebido_em, nota, online)
  values (p.espaco_id, p.utente_id, p.consulta_id, p.criado_por, p_valor,
          case t.metodo when 'mbw' then 'mbway' when 'mb' then 'multibanco' else 'cartao' end,
          (now() at time zone 'Europe/Lisbon')::date, left('Pagamento online · ' || p.descricao, 500), true)
  returning id into v_pag;
  update public.pagamentos_tentativas set estado = 'pago' where easypay_id = p_easypay_id;
  update public.pedidos_pagamento set estado = 'pago', metodo = t.metodo, pagamento_id = v_pag, pago_em = now() where id = p.id;
  for v_membro in select m.id from public.membros m where m.espaco_id = p.espaco_id and m.estado = 'ativo'
    and (m.id = p.criado_por or m.papel_admin is not null or m.funcao = 'administrativo') loop
    perform public.notificar_membro(v_membro, 'pagamento_online', p.utente_id, p.id,
      jsonb_build_object('valor', p_valor, 'metodo', t.metodo));
  end loop;
  return 'pago';
end $$;
revoke execute on function public.confirmar_pagamento_online(text, numeric) from public, anon, authenticated;
grant execute on function public.confirmar_pagamento_online(text, numeric) to service_role;

create or replace function public.falhar_tentativa_pagamento(p_easypay_id text)
returns void language sql security definer set search_path = public as $$
  update public.pagamentos_tentativas set estado = 'falhado' where easypay_id = p_easypay_id and estado = 'pendente';
$$;
revoke execute on function public.falhar_tentativa_pagamento(text) from public, anon, authenticated;
grant execute on function public.falhar_tentativa_pagamento(text) to service_role;

-- App do utente: pagamentos por fazer.
create or replace function public.meus_pagamentos_app()
returns table (espaco_nome text, descricao text, valor numeric, estado text, token uuid, criado_em timestamptz, expira_em timestamptz)
language sql stable security definer set search_path = public as $$
  select e.nome, p.descricao, p.valor,
         case when p.estado = 'pendente' and p.expira_em < now() then 'expirado' else p.estado end,
         case when p.estado = 'pendente' then p.token end, p.criado_em, p.expira_em
  from public.utente_contas uc
  join public.pedidos_pagamento p on p.utente_id = uc.utente_id
  join public.espacos e on e.id = p.espaco_id
  where uc.user_id = auth.uid() and p.estado <> 'cancelado' and p.criado_em > now() - interval '365 days'
  order by p.criado_em desc
$$;
revoke execute on function public.meus_pagamentos_app() from public, anon;
