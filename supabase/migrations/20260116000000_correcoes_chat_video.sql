-- Correções:
-- 1) Chat do utente: as regras de leitura consultavam a tabela utentes, que o utente não pode ler.
--    Passam a usar funções que só devolvem o estado/espaço a quem está ligado à ficha.
-- 2) Links de videoconsulta: o Postgres não aceita repetições acima de 255 numa expressão regular
--    ({4,500} tornava qualquer link inválido). Passa a "https:// sem espaços" + até 500 caracteres.

create or replace function public.estado_chat_app(p_utente uuid)
returns text language sql stable security definer set search_path = public as $$
  select u.chat_estado from public.utentes u
  where u.id = p_utente and public.e_conta_do_utente(p_utente)
$$;
revoke execute on function public.estado_chat_app(uuid) from public, anon;

create or replace function public.espaco_do_utente_app(p_utente uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select u.espaco_id from public.utentes u
  where u.id = p_utente and public.e_conta_do_utente(p_utente)
$$;
revoke execute on function public.espaco_do_utente_app(uuid) from public, anon;

drop policy chat_utente_ler on public.chat_mensagens;
create policy chat_utente_ler on public.chat_mensagens for select to authenticated
  using (public.estado_chat_app(utente_id) in ('ativo', 'bloqueado'));
drop policy chat_utente_enviar on public.chat_mensagens;
create policy chat_utente_enviar on public.chat_mensagens for insert to authenticated
  with check (do_utente and autor_membro_id is null
              and public.estado_chat_app(utente_id) = 'ativo');

drop policy chat_anexos_utente_ler on storage.objects;
create policy chat_anexos_utente_ler on storage.objects for select to authenticated
  using (bucket_id = 'chat-anexos' and public.estado_chat_app(public.anexo_utente(name)) in ('ativo', 'bloqueado'));
drop policy chat_anexos_utente_enviar on storage.objects;
create policy chat_anexos_utente_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-anexos' and public.estado_chat_app(public.anexo_utente(name)) = 'ativo'
              and public.espaco_do_utente_app(public.anexo_utente(name))::text = (storage.foldername(name))[1]);

alter table public.consultas drop constraint if exists consultas_video_link_check;
alter table public.consultas add constraint consultas_video_link_check
  check (video_link is null or (video_link ~ '^https://\S+$' and length(video_link) <= 500));
alter table public.membros drop constraint if exists membros_video_link_padrao_check;
alter table public.membros add constraint membros_video_link_padrao_check
  check (video_link_padrao is null or (video_link_padrao ~ '^https://\S+$' and length(video_link_padrao) <= 500));

create or replace function public.definir_video_padrao(p_espaco uuid, p_link text)
returns void language plpgsql security definer set search_path = public as $$
declare v text := nullif(trim(p_link), '');
begin
  if v is not null and (v !~ '^https://\S+$' or length(v) > 500) then raise exception 'Link inválido'; end if;
  update public.membros set video_link_padrao = v
  where espaco_id = p_espaco and user_id = auth.uid() and estado = 'ativo';
end $$;
revoke execute on function public.definir_video_padrao(uuid, text) from public, anon;
