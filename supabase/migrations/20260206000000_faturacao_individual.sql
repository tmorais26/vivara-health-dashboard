-- Programa de faturação certificado também para o médico individual.
-- Quem trabalha a recibos verdes passa-os no Portal das Finanças (a Vivara abre a página e deixa os
-- dados prontos a copiar); quem tem empresa, ou já usa InvoiceXpress ou Vendus, liga o programa e as
-- faturas-recibo saem sozinhas, como nas clínicas. Só muda a verificação do tipo de espaço.

create or replace function public.definir_faturacao_programa(p_espaco uuid, p_fornecedor text, p_conta text,
  p_api_key text, p_modo text, p_auto boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_cfg public.faturacao_config; v_key uuid; v_conta text := nullif(lower(trim(p_conta)), '');
begin
  if not public.e_admin(p_espaco) then raise exception 'Só a administração configura a faturação'; end if;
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
