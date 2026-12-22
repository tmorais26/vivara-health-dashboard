-- Rascunho do diário a partir da conversa da consulta (IA) e fila de «Validações».
--
-- Desligado por omissão: a administração liga em Definições, depois de ler o aviso.
-- Fluxo: o profissional confirma que o utente foi informado e concordou, grava a consulta no
-- browser; o áudio vai para um bucket privado e temporário (UE), o servidor transcreve (UE),
-- prepara um rascunho em S/O/A/P e APAGA o áudio e a transcrição no fornecedor. Fica só o
-- rascunho, visível apenas ao autor, até ele o aprovar (vira nota do diário, marcada como
-- feita com IA) ou rejeitar. Nada entra na ficha sem a decisão do profissional.

alter table public.espacos add column if not exists ia_transcricao boolean not null default false;
alter table public.espacos add column if not exists ia_transcricao_ligado_por uuid references auth.users(id);
alter table public.espacos add column if not exists ia_transcricao_ligado_em timestamptz;

create or replace function public.definir_ia_transcricao(p_espaco uuid, p_ligar boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin(p_espaco) then raise exception 'Só a administração pode alterar esta opção'; end if;
  update public.espacos
  set ia_transcricao = p_ligar,
      ia_transcricao_ligado_por = case when p_ligar then auth.uid() else ia_transcricao_ligado_por end,
      ia_transcricao_ligado_em = case when p_ligar then now() else ia_transcricao_ligado_em end
  where id = p_espaco;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (p_espaco, auth.uid(), case when p_ligar then 'ia_transcricao_ligada' else 'ia_transcricao_desligada' end, p_espaco::text, null);
end $$;
revoke execute on function public.definir_ia_transcricao(uuid, boolean) from public, anon;

-- Notas do diário feitas a partir de um rascunho de IA (aprovado pelo profissional).
alter table public.diarios add column if not exists gerado_por_ia boolean not null default false;

create table public.rascunhos_ia (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  utente_id uuid not null references public.utentes(id) on delete cascade,
  consulta_id uuid references public.consultas(id) on delete set null,
  autor_id uuid not null references public.membros(id) on delete cascade,
  tipo text not null default 'diario_consulta' check (tipo in ('diario_consulta')),
  estado text not null default 'a_processar'
    check (estado in ('a_processar', 'pendente', 'aprovado', 'rejeitado', 'erro')),
  -- {s, o, a, p}: texto proposto. Não se guarda o áudio nem a transcrição.
  conteudo jsonb,
  consentimento_texto text not null,
  consentimento_em timestamptz not null default now(),
  audio_path text,
  -- Identificador da transcrição no fornecedor, enquanto está a ser feita (apagada no fim).
  transcricao_ref text,
  erro text,
  diario_id uuid references public.diarios(id) on delete set null,
  criado_em timestamptz not null default now(),
  decidido_em timestamptz
);
create index on public.rascunhos_ia (autor_id, estado, criado_em desc);
alter table public.rascunhos_ia enable row level security;

-- É o autor deste rascunho (o membro da sessão)?
create or replace function public.e_autor_rascunho(p_autor uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros m where m.id = p_autor and m.user_id = auth.uid() and m.estado = 'ativo')
$$;
revoke execute on function public.e_autor_rascunho(uuid) from public, anon;

-- Só o autor vê os seus rascunhos. Cria-se só para utentes que segue, com a opção ligada.
create policy rascunhos_ia_ler on public.rascunhos_ia for select to authenticated
  using (public.e_autor_rascunho(autor_id));
create policy rascunhos_ia_criar on public.rascunhos_ia for insert to authenticated
  with check (
    public.e_autor_rascunho(autor_id)
    and estado = 'a_processar'
    and public.clinico_que_segue(espaco_id, utente_id)
    and (select e.ia_transcricao from public.espacos e where e.id = espaco_id)
  );
revoke update, delete on public.rascunhos_ia from anon, authenticated;

-- Aprovar: a nota do diário já foi guardada pelo profissional (com o texto que ele reviu).
create or replace function public.aprovar_rascunho_ia(p_rascunho uuid, p_diario uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.rascunhos_ia;
begin
  select * into r from public.rascunhos_ia where id = p_rascunho for update;
  if r.id is null or not public.e_autor_rascunho(r.autor_id) then raise exception 'Sem acesso'; end if;
  if r.estado <> 'pendente' then raise exception 'Este rascunho já foi tratado'; end if;
  if not exists (select 1 from public.diarios d where d.id = p_diario and d.autor_id = r.autor_id and d.utente_id = r.utente_id) then
    raise exception 'Nota inválida';
  end if;
  update public.rascunhos_ia set estado = 'aprovado', diario_id = p_diario, decidido_em = now() where id = r.id;
  update public.diarios set gerado_por_ia = true where id = p_diario;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (r.espaco_id, auth.uid(), 'rascunho_ia_aprovado', r.utente_id::text, jsonb_build_object('rascunho', r.id, 'diario', p_diario));
end $$;
revoke execute on function public.aprovar_rascunho_ia(uuid, uuid) from public, anon;

create or replace function public.rejeitar_rascunho_ia(p_rascunho uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.rascunhos_ia;
begin
  select * into r from public.rascunhos_ia where id = p_rascunho for update;
  if r.id is null or not public.e_autor_rascunho(r.autor_id) then raise exception 'Sem acesso'; end if;
  if r.estado not in ('pendente', 'erro') then raise exception 'Este rascunho já foi tratado'; end if;
  -- O texto proposto deixa de ser guardado.
  update public.rascunhos_ia set estado = 'rejeitado', conteudo = null, decidido_em = now() where id = r.id;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (r.espaco_id, auth.uid(), 'rascunho_ia_rejeitado', r.utente_id::text, jsonb_build_object('rascunho', r.id));
end $$;
revoke execute on function public.rejeitar_rascunho_ia(uuid) from public, anon;

-- Gravações temporárias: <espaco>/<utente>/<rascunho>.webm, só quem segue o utente envia.
-- O servidor apaga cada ficheiro logo depois de transcrever; ninguém as lê no browser.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gravacoes', 'gravacoes', false, 104857600,
        array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav'])
on conflict (id) do nothing;
drop policy if exists gravacoes_enviar on storage.objects;
create policy gravacoes_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'gravacoes' and public.ficheiro_clinico_permitido(name));
