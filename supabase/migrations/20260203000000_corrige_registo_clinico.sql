-- Corrige tg_registo_clinico_alterado: a condição «tg_table_name = 'medicacoes' and new.estado …»
-- era avaliada em tabelas sem a coluna estado (alergias, resultados, alvos_marcador) e qualquer
-- UPDATE nelas falhava com «record "new" has no field "estado"» (ex.: alterar um alvo, desativar
-- uma alergia). O acesso a new.estado passa a acontecer só em medicacoes.
create or replace function public.tg_registo_clinico_alterado()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.autor_id := old.autor_id;
    new.criado_em := old.criado_em;
    new.atualizado_em := now();
    if tg_table_name = 'medicacoes' then
      if new.estado is distinct from old.estado then
        new.estado_em := now();
      end if;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.tg_registo_clinico_alterado() from public, anon, authenticated;
