-- Declarações com vinheta, assinatura em imagem e verificação por QR.
--
-- 1) Identidade profissional de cada utilizador: imagens da assinatura e da vinheta, guardadas
--    num bucket privado (<user_id>/assinatura.* e <user_id>/vinheta.*). Só o próprio as vê e altera;
--    o PDF é gerado no browser de quem emite.
-- 2) Documentos emitidos passam a guardar o PDF tal como foi entregue (<espaco>/<utente>/<id>.pdf),
--    o SHA-256 desse ficheiro e um código de verificação (impresso no QR).
-- 3) verificar_documento(código): página pública de verificação. Devolve só o necessário para
--    confirmar a autenticidade (tipo, título, data, profissional, cédula, local e as iniciais do
--    utente) e o SHA-256 para comparar com o ficheiro. Nunca devolve o texto do documento.
-- Nota: a assinatura em imagem não é uma assinatura eletrónica qualificada.

create table public.identidade_profissional (
  user_id uuid primary key references auth.users(id) on delete cascade,
  assinatura_path text check (assinatura_path is null or assinatura_path like user_id::text || '/%'),
  vinheta_path text check (vinheta_path is null or vinheta_path like user_id::text || '/%'),
  usar_assinatura boolean not null default true,
  usar_vinheta boolean not null default true,
  atualizado_em timestamptz not null default now()
);
alter table public.identidade_profissional enable row level security;
create policy identidade_ler on public.identidade_profissional for select to authenticated
  using (user_id = (select auth.uid()));
create policy identidade_criar on public.identidade_profissional for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy identidade_alterar on public.identidade_profissional for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy identidade_apagar on public.identidade_profissional for delete to authenticated
  using (user_id = (select auth.uid()));
create policy exige_2fa on public.identidade_profissional as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('identidade-profissional', 'identidade-profissional', false, 1048576,
        array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

create policy identidade_ficheiros_ler on storage.objects for select to authenticated
  using (bucket_id = 'identidade-profissional'
         and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.mfa_ok()));
create policy identidade_ficheiros_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'identidade-profissional'
              and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.mfa_ok()));
create policy identidade_ficheiros_alterar on storage.objects for update to authenticated
  using (bucket_id = 'identidade-profissional'
         and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.mfa_ok()))
  with check (bucket_id = 'identidade-profissional'
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy identidade_ficheiros_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'identidade-profissional'
         and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.mfa_ok()));

-- 2) PDF guardado e verificação
alter table public.documentos_emitidos
  add column verificacao_token uuid unique default gen_random_uuid(),
  add column pdf_path text,
  add column pdf_sha256 text check (pdf_sha256 is null or pdf_sha256 ~ '^[0-9a-f]{64}$');

-- O ficheiro tem de estar na pasta do próprio documento: <espaco>/<utente>/<id>.pdf.
-- A data de emissão é sempre a do servidor (não pode ser antedatada).
create or replace function public.tg_documento_pdf_coerente()
returns trigger language plpgsql set search_path = public as $$
begin
  new.emitido_em := now();
  if new.pdf_path is not null
     and new.pdf_path <> new.espaco_id || '/' || new.utente_id || '/' || new.id || '.pdf' then
    raise exception 'Ficheiro do documento inválido';
  end if;
  if (new.pdf_path is null) <> (new.pdf_sha256 is null) then
    raise exception 'Ficheiro do documento inválido';
  end if;
  return new;
end $$;
revoke execute on function public.tg_documento_pdf_coerente() from public, anon, authenticated;
create trigger documentos_pdf_coerente before insert on public.documentos_emitidos
  for each row execute function public.tg_documento_pdf_coerente();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos-emitidos', 'documentos-emitidos', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

-- Enviar: quem pode emitir documentos para este utente (clínico que o segue ou administrativa).
create or replace function public.pode_enviar_documento_pdf(p_nome text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.utentes u join public.membros eu on eu.espaco_id = u.espaco_id
    where u.espaco_id::text = (storage.foldername(p_nome))[1]
      and u.id::text = (storage.foldername(p_nome))[2]
      and eu.user_id = auth.uid() and eu.estado = 'ativo'
      and ((eu.funcao in ('medico', 'profissional') and public.segue_utente(u.id))
           or eu.funcao = 'administrativo'))
$$;
-- Ler: quem pode ver o documento a que o ficheiro pertence.
create or replace function public.pode_ler_documento_pdf(p_nome text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.documentos_emitidos d
    where d.pdf_path = p_nome
      and public.pode_ver_documento_linha(d.espaco_id, d.autor_id, d.utente_id))
$$;
revoke execute on function public.pode_enviar_documento_pdf(text), public.pode_ler_documento_pdf(text)
  from public, anon;

create policy documentos_pdf_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos-emitidos' and public.pode_enviar_documento_pdf(name)
              and (select public.mfa_ok()));
create policy documentos_pdf_ler on storage.objects for select to authenticated
  using (bucket_id = 'documentos-emitidos' and public.pode_ler_documento_pdf(name)
         and (select public.mfa_ok()));
-- Sem UPDATE nem DELETE: o ficheiro fica como foi entregue.

-- 3) Verificação pública
create or replace function public.verificar_documento(p_codigo uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'tipo', d.tipo,
    'titulo', d.titulo,
    'emitido_em', d.emitido_em,
    'profissional', d.cabecalho ->> 'nome',
    'funcao', nullif(d.cabecalho ->> 'funcao', ''),
    'cedula', nullif(d.cabecalho ->> 'cedula', ''),
    'local', coalesce(nullif(d.cabecalho ->> 'espaco', ''), e.nome),
    'utente_iniciais', (select string_agg(left(p, 1) || '.', ' ')
                        from regexp_split_to_table(trim(u.nome), '\s+') with ordinality as t(p, n)
                        where length(p) > 2 or n = 1),
    'sha256', d.pdf_sha256,
    'referencia', upper(left(d.id::text, 8)))
  from public.documentos_emitidos d
  join public.espacos e on e.id = d.espaco_id
  join public.utentes u on u.id = d.utente_id
  where d.verificacao_token = p_codigo
$$;
revoke execute on function public.verificar_documento(uuid) from public;
grant execute on function public.verificar_documento(uuid) to anon, authenticated;
