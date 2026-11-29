-- Cobrança automática (só clínicas com pagamentos online): quando uma consulta fica «realizada» e
-- não foi paga ao balcão, ao fim de X horas (por defeito 2) cria-se o pedido de pagamento com
-- referência Multibanco e envia-se o email ao utente. Lembretes aos 7 e 15 dias (configuráveis).
-- O servidor da aplicação é chamado de hora a hora pelo pg_cron (pg_net), com um segredo do Vault.

create extension if not exists pg_net;

alter table public.pagamentos_config
  add column if not exists cobranca_auto boolean not null default true,
  add column if not exists espera_horas int not null default 2 check (espera_horas between 0 and 72),
  add column if not exists lembrete1_dias int not null default 7 check (lembrete1_dias between 1 and 60),
  add column if not exists lembrete2_dias int not null default 15 check (lembrete2_dias between 1 and 90);
alter table public.pagamentos_config alter column validade_dias set default 30;
alter table public.pagamentos_config add constraint lembretes_ordem check (lembrete2_dias > lembrete1_dias);

alter table public.pedidos_pagamento
  add column if not exists origem text not null default 'manual' check (origem in ('manual', 'auto')),
  add column if not exists enviado_em timestamptz,
  add column if not exists lembrete1_em timestamptz,
  add column if not exists lembrete2_em timestamptz;
create unique index if not exists pedidos_pagamento_consulta_auto
  on public.pedidos_pagamento (consulta_id) where origem = 'auto';

-- Administração: ligar/desligar e prazos.
create or replace function public.definir_cobranca_auto(p_espaco uuid, p_ligar boolean, p_espera_horas int,
  p_lembrete1 int, p_lembrete2 int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin(p_espaco) then raise exception 'Só a administração'; end if;
  update public.pagamentos_config set cobranca_auto = p_ligar, espera_horas = p_espera_horas,
    lembrete1_dias = p_lembrete1, lembrete2_dias = p_lembrete2, atualizado_em = now()
  where espaco_id = p_espaco;
  if not found then raise exception 'Configure primeiro os pagamentos online'; end if;
end $$;
revoke execute on function public.definir_cobranca_auto(uuid, boolean, int, int, int) from public, anon;

-- Servidor: consultas realizadas, por pagar, já passado o tempo de espera, sem pedido criado.
create or replace function public.cobrancas_devidas()
returns table (consulta_id uuid, espaco_id uuid, utente_id uuid, valor numeric, inicio timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.espaco_id, c.utente_id,
         c.valor - coalesce((select sum(p.valor) from public.pagamentos p
                             where p.consulta_id = c.id and p.estado = 'valido'), 0),
         c.inicio
  from public.consultas c
  join public.espacos e on e.id = c.espaco_id and e.tipo = 'clinica'
  join public.pagamentos_config cfg on cfg.espaco_id = c.espaco_id and cfg.ativo and cfg.cobranca_auto
  where c.estado = 'realizada' and c.valor > 0
    and c.inicio > now() - interval '14 days'
    and c.inicio + make_interval(mins => c.duracao_min) + make_interval(hours => cfg.espera_horas) <= now()
    and c.valor > coalesce((select sum(p.valor) from public.pagamentos p
                            where p.consulta_id = c.id and p.estado = 'valido'), 0)
    and not exists (select 1 from public.pedidos_pagamento pp where pp.consulta_id = c.id)
    -- a receção já pediu o pagamento deste utente à mão depois da consulta: não duplica
    and not exists (select 1 from public.pedidos_pagamento pp where pp.utente_id = c.utente_id
                    and pp.estado = 'pendente' and pp.criado_em >= c.inicio)
  limit 200
$$;
revoke execute on function public.cobrancas_devidas() from public, anon, authenticated;
grant execute on function public.cobrancas_devidas() to service_role;

create or replace function public.criar_pedido_auto(p_consulta uuid, p_valor numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare c public.consultas; cfg public.pagamentos_config; v_membro uuid; v_token uuid;
begin
  select * into c from public.consultas where id = p_consulta;
  select * into cfg from public.pagamentos_config where espaco_id = c.espaco_id and ativo;
  if not found or p_valor <= 0 then return null; end if;
  select m.id into v_membro from public.membros m
  where m.espaco_id = c.espaco_id and m.estado = 'ativo' and m.papel_admin is not null
  order by m.criado_em limit 1;
  insert into public.pedidos_pagamento (espaco_id, utente_id, consulta_id, valor, descricao, criado_por, expira_em, origem)
  values (c.espaco_id, c.utente_id, c.id, round(p_valor, 2),
          'Consulta de ' || to_char(c.inicio at time zone 'Europe/Lisbon', 'DD/MM/YYYY'),
          coalesce(v_membro, c.profissional_id),
          now() + make_interval(days => greatest(cfg.validade_dias, cfg.lembrete2_dias + 7)), 'auto')
  on conflict do nothing
  returning token into v_token;
  return v_token;
end $$;
revoke execute on function public.criar_pedido_auto(uuid, numeric) from public, anon, authenticated;
grant execute on function public.criar_pedido_auto(uuid, numeric) to service_role;

-- Servidor: emails a enviar (inicial e lembretes), só de pedidos ainda por pagar e válidos.
create or replace function public.envios_cobranca_pendentes()
returns table (pedido_id uuid, token uuid, tipo text, email text, nome text, espaco text, valor numeric,
               descricao text, mb_entidade text, mb_referencia text, expira_em timestamptz, metodos text[])
language sql stable security definer set search_path = public as $$
  select p.id, p.token,
         case when p.enviado_em is null then 'inicial'
              when p.lembrete1_em is null then 'lembrete1' else 'lembrete2' end,
         u.email, u.nome, e.nome, p.valor, p.descricao, p.mb_entidade, p.mb_referencia, p.expira_em, cfg.metodos
  from public.pedidos_pagamento p
  join public.utentes u on u.id = p.utente_id
  join public.espacos e on e.id = p.espaco_id and e.tipo = 'clinica'
  join public.pagamentos_config cfg on cfg.espaco_id = p.espaco_id and cfg.ativo
  where p.estado = 'pendente' and p.expira_em > now() and u.email is not null
    and (
      (p.enviado_em is null and p.origem = 'auto' and cfg.cobranca_auto and p.criado_em > now() - interval '7 days')
      or (p.enviado_em is not null and p.lembrete1_em is null and cfg.cobranca_auto
          and p.criado_em + make_interval(days => cfg.lembrete1_dias) <= now())
      or (p.lembrete1_em is not null and p.lembrete2_em is null and cfg.cobranca_auto
          and p.criado_em + make_interval(days => cfg.lembrete2_dias) <= now())
    )
  limit 200
$$;
revoke execute on function public.envios_cobranca_pendentes() from public, anon, authenticated;
grant execute on function public.envios_cobranca_pendentes() to service_role;

create or replace function public.marcar_envio_cobranca(p_pedido uuid, p_tipo text)
returns void language sql security definer set search_path = public as $$
  update public.pedidos_pagamento set
    enviado_em = case when p_tipo = 'inicial' then coalesce(enviado_em, now()) else enviado_em end,
    lembrete1_em = case when p_tipo = 'lembrete1' then now() else lembrete1_em end,
    lembrete2_em = case when p_tipo = 'lembrete2' then now() else lembrete2_em end
  where id = p_pedido;
$$;
revoke execute on function public.marcar_envio_cobranca(uuid, text) from public, anon, authenticated;
grant execute on function public.marcar_envio_cobranca(uuid, text) to service_role;

-- Segredo partilhado entre o pg_cron e o servidor (nunca sai da base de dados em claro para o cliente).
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'cron_cobrancas') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cron_cobrancas', 'Segredo do pg_cron para /api/cobrancas');
  end if;
  if not exists (select 1 from vault.secrets where name = 'cobrancas_url') then
    perform vault.create_secret('https://vivara-plataforma-medico.vercel.app/api/cobrancas', 'cobrancas_url', 'Endereço chamado de hora a hora');
  end if;
end $$;

create or replace function public.validar_segredo_cron(p_segredo text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(length(p_segredo) = 64 and p_segredo = (select decrypted_secret from vault.decrypted_secrets where name = 'cron_cobrancas'), false)
$$;
revoke execute on function public.validar_segredo_cron(text) from public, anon, authenticated;
grant execute on function public.validar_segredo_cron(text) to service_role;

create or replace function public.chamar_cobrancas()
returns void language sql security definer set search_path = public as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'cobrancas_url'),
    headers := jsonb_build_object('Content-Type', 'application/json',
      'X-Cron-Secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_cobrancas')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000);
$$;
revoke execute on function public.chamar_cobrancas() from public, anon, authenticated;

select cron.schedule('vivara-cobrancas', '7 * * * *', 'select public.chamar_cobrancas()');
