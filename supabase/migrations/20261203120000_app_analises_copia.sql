-- Cópia na conta das análises que o utente carrega na app.
-- Responsável: Vivara (o que o utente faz na app por iniciativa própria).
-- Só o próprio utente lê e escreve; tudo se apaga com a conta (cascade + storage
-- removido no servidor antes de apagar o utilizador).

create table if not exists public.app_definicoes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  copia_analises boolean not null default true,
  atualizada_em timestamptz not null default now()
);

create table if not exists public.app_analises (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 80),
  -- Valores lidos, texto extraído e metadados (o mesmo formato guardado no telemóvel).
  dados jsonb not null default '{}'::jsonb,
  tem_ficheiro boolean not null default false,
  -- Marca de apagada: avisa os outros telemóveis da pessoa. O conteúdo é limpo.
  apagada boolean not null default false,
  atualizada_em timestamptz not null default now(),
  primary key (user_id, id),
  check (pg_column_size(dados) < 1048576)
);

alter table public.app_definicoes enable row level security;
alter table public.app_analises enable row level security;

drop policy if exists "dono" on public.app_definicoes;
create policy "dono" on public.app_definicoes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "dono" on public.app_analises;
create policy "dono" on public.app_analises for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Ficheiros originais (PDF/fotografia): <user_id>/<id da análise>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-analises', 'app-analises', false, 15728640,
        array['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "app_analises_dono_ler" on storage.objects;
create policy "app_analises_dono_ler" on storage.objects for select to authenticated
  using (bucket_id = 'app-analises' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "app_analises_dono_criar" on storage.objects;
create policy "app_analises_dono_criar" on storage.objects for insert to authenticated
  with check (bucket_id = 'app-analises' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "app_analises_dono_mudar" on storage.objects;
create policy "app_analises_dono_mudar" on storage.objects for update to authenticated
  using (bucket_id = 'app-analises' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "app_analises_dono_apagar" on storage.objects;
create policy "app_analises_dono_apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'app-analises' and (storage.foldername(name))[1] = (select auth.uid())::text);
