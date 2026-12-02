-- Faturação no programa certificado da própria clínica (só clínicas).
-- A Vivara não emite faturas: pede ao programa de faturação da clínica (InvoiceXpress, Vendus, …)
-- que emita a fatura-recibo de cada pagamento, com o NIF e a série da clínica, e guarda o número.
-- Sem programa ligado ("manual"), tudo fica como antes: a clínica emite fora e escreve o número.
-- A chave da API fica cifrada no Vault e só o servidor a lê.

-- 1) Configuração por espaço ---------------------------------------------------------------
create table public.faturacao_config (
  espaco_id uuid primary key references public.espacos(id) on delete cascade,
  fornecedor text not null default 'manual' check (fornecedor in ('manual', 'invoicexpress', 'vendus')),
  conta text check (conta ~ '^[a-z0-9-]{1,63}$'),
  api_key_id uuid,
  modo text not null default 'producao' check (modo in ('teste', 'producao')),
  emitir_auto boolean not null default true,
  ultimo_teste_em timestamptz,
  ultimo_teste_ok boolean,
  atualizado_em timestamptz not null default now()
);
alter table public.faturacao_config enable row level security;
create policy faturacao_config_ler on public.faturacao_config for select to authenticated
  using (public.e_faturacao(espaco_id));
create policy exige_2fa on public.faturacao_config as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

create or replace function public.definir_faturacao_programa(p_espaco uuid, p_fornecedor text, p_conta text,
  p_api_key text, p_modo text, p_auto boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_cfg public.faturacao_config; v_key uuid; v_conta text := nullif(lower(trim(p_conta)), '');
begin
  if not public.e_admin(p_espaco) then raise exception 'Só a administração configura a faturação'; end if;
  if (select tipo from public.espacos where id = p_espaco) <> 'clinica' then
    raise exception 'A ligação ao programa de faturação é do Plano Clínica';
  end if;
  if p_fornecedor not in ('manual', 'invoicexpress', 'vendus') then raise exception 'Programa inválido'; end if;
  if p_modo not in ('teste', 'producao') then raise exception 'Modo inválido'; end if;
  select * into v_cfg from public.faturacao_config where espaco_id = p_espaco;
  v_key := v_cfg.api_key_id;
  if nullif(trim(p_api_key), '') is not null then
    if trim(p_api_key) !~ '^[A-Za-z0-9_.:-]{8,200}$' then raise exception 'Chave da API inválida'; end if;
    if v_key is null then
      v_key := vault.create_secret(trim(p_api_key), 'faturacao_' || p_espaco::text, 'Chave do programa de faturação do espaço');
    else
      perform vault.update_secret(v_key, trim(p_api_key));
    end if;
  end if;
  if p_fornecedor <> 'manual' and v_key is null then raise exception 'Indique a chave da API'; end if;
  if p_fornecedor = 'invoicexpress' and v_conta is null then raise exception 'Indique o nome da conta InvoiceXpress'; end if;
  insert into public.faturacao_config (espaco_id, fornecedor, conta, api_key_id, modo, emitir_auto, atualizado_em,
    ultimo_teste_em, ultimo_teste_ok)
  values (p_espaco, p_fornecedor, case when p_fornecedor = 'invoicexpress' then v_conta end, v_key, p_modo,
    coalesce(p_auto, true), now(), null, null)
  on conflict (espaco_id) do update set fornecedor = excluded.fornecedor, conta = excluded.conta,
    api_key_id = excluded.api_key_id, modo = excluded.modo, emitir_auto = excluded.emitir_auto,
    atualizado_em = now(),
    ultimo_teste_em = case when nullif(trim(p_api_key), '') is null and faturacao_config.fornecedor = excluded.fornecedor
      and faturacao_config.conta is not distinct from excluded.conta then faturacao_config.ultimo_teste_em end,
    ultimo_teste_ok = case when nullif(trim(p_api_key), '') is null and faturacao_config.fornecedor = excluded.fornecedor
      and faturacao_config.conta is not distinct from excluded.conta then faturacao_config.ultimo_teste_ok end;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (p_espaco, auth.uid(), 'faturacao_config', p_espaco::text,
          jsonb_build_object('fornecedor', p_fornecedor, 'modo', p_modo, 'auto', p_auto,
                             'chave_alterada', nullif(trim(p_api_key), '') is not null));
end $$;
revoke execute on function public.definir_faturacao_programa(uuid, text, text, text, text, boolean) from public, anon;

-- Só o servidor (service_role) lê as credenciais.
create or replace function public.faturacao_credenciais(p_espaco uuid)
returns table (fornecedor text, conta text, modo text, api_key text)
language sql stable security definer set search_path = public as $$
  select c.fornecedor, c.conta, c.modo, s.decrypted_secret
  from public.faturacao_config c
  join vault.decrypted_secrets s on s.id = c.api_key_id
  where c.espaco_id = p_espaco and c.fornecedor <> 'manual'
$$;
revoke execute on function public.faturacao_credenciais(uuid) from public, anon, authenticated;
grant execute on function public.faturacao_credenciais(uuid) to service_role;

create or replace function public.registar_teste_faturacao(p_espaco uuid, p_ok boolean)
returns void language sql security definer set search_path = public as $$
  update public.faturacao_config set ultimo_teste_em = now(), ultimo_teste_ok = p_ok where espaco_id = p_espaco
$$;
revoke execute on function public.registar_teste_faturacao(uuid, boolean) from public, anon, authenticated;
grant execute on function public.registar_teste_faturacao(uuid, boolean) to service_role;

-- 2) Documentos a emitir no programa da clínica ---------------------------------------------
create table public.documentos_faturacao (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  pagamento_id uuid not null references public.pagamentos(id) on delete restrict,
  tipo text not null check (tipo in ('FR', 'NC')),
  origem_id uuid references public.documentos_faturacao(id) on delete restrict,
  fornecedor text not null,
  estado text not null default 'pendente' check (estado in ('pendente', 'a_emitir', 'emitido', 'erro', 'cancelado')),
  numero text,
  externo_id text,
  motivo text,
  erro text,
  tentativas int not null default 0,
  tentado_em timestamptz,
  criado_em timestamptz not null default now(),
  emitido_em timestamptz,
  unique (pagamento_id, tipo)
);
create index documentos_faturacao_fila on public.documentos_faturacao (estado, criado_em)
  where estado in ('pendente', 'a_emitir');
alter table public.documentos_faturacao enable row level security;
create policy documentos_faturacao_ler on public.documentos_faturacao for select to authenticated
  using (public.e_faturacao(espaco_id));
create policy exige_2fa on public.documentos_faturacao as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Um pagamento novo (balcão ou online) entra na fila, se a clínica tiver programa ligado e
-- emissão automática. Se o número da fatura já foi escrito à mão, não se emite outra.
create or replace function public.tg_pagamento_fatura()
returns trigger language plpgsql security definer set search_path = public as $$
declare cfg public.faturacao_config;
begin
  select * into cfg from public.faturacao_config where espaco_id = new.espaco_id;
  if tg_op = 'INSERT' then
    if found and cfg.fornecedor <> 'manual' and cfg.emitir_auto and new.estado = 'valido'
       and nullif(trim(new.fatura_ref), '') is null then
      insert into public.documentos_faturacao (espaco_id, pagamento_id, tipo, fornecedor)
      values (new.espaco_id, new.id, 'FR', cfg.fornecedor)
      on conflict (pagamento_id, tipo) do nothing;
    end if;
  elsif new.estado = 'anulado' and old.estado <> 'anulado' then
    -- Fatura ainda não emitida: já não se emite. Fatura emitida: emite-se a nota de crédito.
    update public.documentos_faturacao set estado = 'cancelado', erro = null
    where pagamento_id = new.id and tipo = 'FR' and estado in ('pendente', 'erro');
    insert into public.documentos_faturacao (espaco_id, pagamento_id, tipo, origem_id, fornecedor, motivo)
    select d.espaco_id, d.pagamento_id, 'NC', d.id, d.fornecedor, left(coalesce(new.anulado_motivo, 'Anulação'), 300)
    from public.documentos_faturacao d
    where d.pagamento_id = new.id and d.tipo = 'FR' and d.estado in ('emitido', 'a_emitir')
    on conflict (pagamento_id, tipo) do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.tg_pagamento_fatura() from public, anon, authenticated;
create trigger pagamentos_fatura after insert or update of estado on public.pagamentos
  for each row execute function public.tg_pagamento_fatura();

-- Pedir (ou repetir) a emissão da fatura de um pagamento já registado.
create or replace function public.pedir_fatura_pagamento(p_pagamento uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare p public.pagamentos; cfg public.faturacao_config; d public.documentos_faturacao; v_id uuid;
begin
  select * into p from public.pagamentos where id = p_pagamento;
  if not found or not public.e_faturacao(p.espaco_id) then raise exception 'Sem acesso'; end if;
  select * into cfg from public.faturacao_config where espaco_id = p.espaco_id;
  if not found or cfg.fornecedor = 'manual' then raise exception 'Sem programa de faturação ligado'; end if;
  select * into d from public.documentos_faturacao where pagamento_id = p.id and tipo = 'NC';
  if found then
    if d.estado = 'erro' then
      update public.documentos_faturacao set estado = 'pendente', tentativas = 0, erro = null where id = d.id;
      return d.id;
    end if;
    raise exception 'A nota de crédito deste pagamento já foi pedida';
  end if;
  select * into d from public.documentos_faturacao where pagamento_id = p.id and tipo = 'FR';
  if found then
    if d.estado in ('erro', 'cancelado') and p.estado = 'valido' then
      update public.documentos_faturacao set estado = 'pendente', tentativas = 0, erro = null where id = d.id;
      return d.id;
    end if;
    raise exception 'A fatura deste pagamento já foi pedida';
  end if;
  if p.estado <> 'valido' then raise exception 'Pagamento anulado'; end if;
  if nullif(trim(p.fatura_ref), '') is not null then raise exception 'Este pagamento já tem fatura'; end if;
  insert into public.documentos_faturacao (espaco_id, pagamento_id, tipo, fornecedor)
  values (p.espaco_id, p.id, 'FR', cfg.fornecedor) returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.pedir_fatura_pagamento(uuid) from public, anon;

-- Servidor: reserva documentos da fila (sem que dois processos peguem no mesmo).
-- Uma nota de crédito só sai depois de a fatura de origem estar emitida.
create or replace function public.reservar_documentos_faturacao(p_espaco uuid, p_limite int)
returns setof public.documentos_faturacao language sql security definer set search_path = public as $$
  update public.documentos_faturacao d set estado = 'a_emitir', tentado_em = now(), tentativas = d.tentativas + 1
  where d.id in (
    select x.id from public.documentos_faturacao x
    where (x.estado = 'pendente' or (x.estado = 'a_emitir' and x.tentado_em < now() - interval '10 minutes'))
      and (p_espaco is null or x.espaco_id = p_espaco)
      and (x.tipo = 'FR' or exists (select 1 from public.documentos_faturacao o where o.id = x.origem_id and o.estado = 'emitido'))
    order by x.criado_em
    limit greatest(least(coalesce(p_limite, 20), 50), 1)
    for update skip locked)
  returning d.*
$$;
revoke execute on function public.reservar_documentos_faturacao(uuid, int) from public, anon, authenticated;
grant execute on function public.reservar_documentos_faturacao(uuid, int) to service_role;

-- Servidor: resultado da emissão. Em caso de erro, volta à fila até 5 tentativas.
create or replace function public.concluir_documento_faturacao(p_id uuid, p_numero text, p_externo text, p_erro text)
returns void language plpgsql security definer set search_path = public as $$
declare d public.documentos_faturacao;
begin
  select * into d from public.documentos_faturacao where id = p_id for update;
  if not found then return; end if;
  if p_erro is null then
    update public.documentos_faturacao set estado = 'emitido', numero = left(p_numero, 60), externo_id = left(p_externo, 100),
      erro = null, emitido_em = now() where id = d.id;
    if d.tipo = 'FR' then
      update public.pagamentos set fatura_ref = left(p_numero, 60)
      where id = d.pagamento_id and nullif(trim(fatura_ref), '') is null;
    end if;
  else
    update public.documentos_faturacao set erro = left(p_erro, 500),
      estado = case when d.tentativas >= 5 then 'erro' else 'pendente' end
    where id = d.id;
  end if;
end $$;
revoke execute on function public.concluir_documento_faturacao(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.concluir_documento_faturacao(uuid, text, text, text) to service_role;
