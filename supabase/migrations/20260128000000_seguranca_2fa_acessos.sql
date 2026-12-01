-- Segurança (RGPD art. 32.º):
-- 1) Autenticação de dois fatores (TOTP, Supabase Auth). Quem tem um segundo fator verificado só
--    acede a dados depois de validar o código (sessão "aal2"); é imposto na própria base de dados.
-- 2) Registo de acessos à ficha do utente (quem abriu e quando), visível à administração.

create or replace function public.mfa_ok()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;
revoke execute on function public.mfa_ok() from public;
grant execute on function public.mfa_ok() to anon, authenticated;

-- Política restritiva em todas as tabelas com RLS: junta-se (AND) às políticas existentes.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
    execute format('drop policy if exists exige_2fa on public.%I', t.tablename);
    execute format('create policy exige_2fa on public.%I as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()))', t.tablename);
  end loop;
end $$;

-- As funções de permissões (usadas também por funções security definer) exigem o mesmo.
create or replace function public.e_membro(p_espaco uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (select 1 from public.membros m
    where m.espaco_id = p_espaco and m.user_id = auth.uid() and m.estado = 'ativo')
$$;
create or replace function public.e_admin(p_espaco uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (select 1 from public.membros m
    where m.espaco_id = p_espaco and m.user_id = auth.uid() and m.estado = 'ativo'
      and m.papel_admin is not null)
$$;
create or replace function public.e_clinico(p_espaco uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (select 1 from public.membros m
    where m.espaco_id = p_espaco and m.user_id = auth.uid() and m.estado = 'ativo'
      and m.funcao in ('medico', 'profissional'))
$$;
create or replace function public.e_faturacao(p_espaco uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (select 1 from public.membros m
    where m.espaco_id = p_espaco and m.user_id = auth.uid() and m.estado = 'ativo'
      and (m.papel_admin is not null or m.funcao = 'administrativo'))
$$;
create or replace function public.meu_membro(p_espaco uuid)
returns public.membros language sql stable security definer set search_path = public as $$
  select m.* from public.membros m
  where m.espaco_id = p_espaco and m.user_id = auth.uid() and m.estado = 'ativo' and public.mfa_ok()
$$;

-- 2) Registo de acessos à ficha.
create index if not exists auditoria_alvo on public.auditoria (alvo, criado_em desc);

create or replace function public.registar_acesso_ficha(p_utente uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_espaco uuid;
begin
  select espaco_id into v_espaco from public.utentes where id = p_utente;
  if v_espaco is null or not public.e_membro(v_espaco) then return; end if;
  -- uma entrada por pessoa e ficha a cada 30 minutos
  if exists (select 1 from public.auditoria a where a.alvo = p_utente::text and a.user_id = auth.uid()
             and a.acao = 'ficha_aberta' and a.criado_em > now() - interval '30 minutes') then return; end if;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (v_espaco, auth.uid(), 'ficha_aberta', p_utente::text, '{}'::jsonb);
end $$;
revoke execute on function public.registar_acesso_ficha(uuid) from public, anon;

-- Administração: quem acedeu e o que foi feito na ficha de um utente.
create or replace function public.acessos_ficha(p_utente uuid)
returns table (quando timestamptz, acao text, pessoa text, funcao text)
language sql stable security definer set search_path = public as $$
  select a.criado_em, a.acao, coalesce(m.nome_exibicao, '—'), m.funcao
  from public.auditoria a
  join public.utentes u on u.id = p_utente
  left join public.membros m on m.espaco_id = a.espaco_id and m.user_id = a.user_id
  where a.alvo = p_utente::text and a.espaco_id = u.espaco_id and public.e_admin(u.espaco_id)
  order by a.criado_em desc
  limit 200
$$;
revoke execute on function public.acessos_ficha(uuid) from public, anon;
