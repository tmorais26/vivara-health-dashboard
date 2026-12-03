-- Compara a estrutura de duas bases (ex.: produção e a base recriada pelas migrações).
-- Corra este ficheiro nas duas e compare as linhas: se um resumo (h) for diferente, há
-- alterações feitas à mão numa delas que não estão nas migrações (ou o contrário).
-- Os resumos das funções ignoram comentários e espaços.
select k, md5(string_agg(v, E'\n' order by v collate "C")) h, count(*) n from (
  select 'colunas' k, format('%s.%s %s %s %s', c.relname, a.attname, format_type(a.atttypid, a.atttypmod),
         coalesce(pg_get_expr(d.adbin, d.adrelid), '-'), a.attnotnull) v
    from pg_attribute a join pg_class c on c.oid = a.attrelid
    join pg_namespace s on s.oid = c.relnamespace and s.nspname = 'public'
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
  union all select 'regras', format('%s %s %s', c.relname, co.conname, pg_get_constraintdef(co.oid))
    from pg_constraint co join pg_class c on c.oid = co.conrelid
    join pg_namespace s on s.oid = c.relnamespace and s.nspname = 'public'
  union all select 'acessos', regexp_replace(format('%s %s %s %s %s %s', tablename, policyname, permissive, cmd,
         coalesce(qual, '-'), coalesce(with_check, '-')), '\s+', ' ', 'g')
    from pg_policies where schemaname = 'public'
  union all select 'funcoes', format('%s(%s) %s', p.proname, pg_get_function_identity_arguments(p.oid),
         md5(regexp_replace(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g')))
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
    where not exists (select 1 from pg_depend dd where dd.objid = p.oid and dd.deptype = 'e')
  union all select 'gatilhos', format('%s %s', c.relname, pg_get_triggerdef(t.oid))
    from pg_trigger t join pg_class c on c.oid = t.tgrelid
    join pg_namespace s on s.oid = c.relnamespace and s.nspname = 'public'
    where not t.tgisinternal
) x group by k order by 1;
