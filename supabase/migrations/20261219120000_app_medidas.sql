-- Altura e peso introduzidos pelo utente na app (Perfil). Sobrepõem-se aos da
-- Whoop quando existem; a app indica sempre de onde vem cada valor.
-- Só o próprio lê e escreve; apaga-se com o utilizador.
create table if not exists public.app_medidas (
  user_id uuid primary key references auth.users(id) on delete cascade,
  altura_cm numeric check (altura_cm is null or (altura_cm >= 50 and altura_cm <= 250)),
  peso_kg numeric check (peso_kg is null or (peso_kg >= 20 and peso_kg <= 400)),
  atualizada_em timestamptz not null default now()
);
alter table public.app_medidas enable row level security;
grant select, insert, update, delete on public.app_medidas to authenticated;
drop policy if exists "medidas: as suas" on public.app_medidas;
create policy "medidas: as suas" on public.app_medidas
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
