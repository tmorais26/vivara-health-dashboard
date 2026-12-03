-- O apagamento em SQL não consegue apagar ficheiros do armazenamento (apagar a
-- linha em storage.objects deixa o ficheiro órfão). Contas com originais na
-- cópia das análises ficam para a tarefa diária do servidor
-- (/api/cron/apagar-contas), que apaga os ficheiros e depois o utilizador.
create or replace function public.purge_closed_accounts() returns integer
language plpgsql security definer set search_path = public, auth, storage as $$
declare n integer := 0; r record;
begin
  for r in select id, user_id from public.account_closures where deleted_at is null and export_until <= now() loop
    if exists (select 1 from storage.objects o where o.bucket_id = 'app-analises' and o.name like r.user_id::text || '/%') then
      continue;
    end if;
    delete from auth.users where id = r.user_id;
    update public.account_closures set deleted_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.purge_closed_accounts() from public, anon, authenticated;
