-- Identificador da conta Whoop de cada ligação (vem nos registos da Whoop).
-- Serve só para saber a que ligação pertence cada aviso (webhook) da Whoop.
alter table public.app_whoop_ligacoes add column if not exists whoop_user_id text;
create unique index if not exists app_whoop_ligacoes_whoop_user on public.app_whoop_ligacoes (whoop_user_id) where whoop_user_id is not null;
