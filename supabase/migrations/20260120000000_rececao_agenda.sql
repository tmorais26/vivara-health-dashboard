-- Receção e agenda: horários e ausências dos profissionais, chegada do utente (sala de espera)
-- e bloqueio de sobreposições na própria base de dados (duas pessoas a marcar ao mesmo tempo).

-- Quem gere a agenda do espaço: administração e administrativos.
create or replace function public.e_rececao(p_espaco uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros m
    where m.espaco_id = p_espaco and m.user_id = auth.uid() and m.estado = 'ativo'
      and (m.papel_admin is not null or m.funcao = 'administrativo'))
$$;
revoke execute on function public.e_rececao(uuid) from public, anon;

-- O próprio profissional ou a receção/administração.
create or replace function public.pode_gerir_agenda_de(p_espaco uuid, p_membro uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.e_rececao(p_espaco)
      or exists (select 1 from public.membros m where m.id = p_membro and m.espaco_id = p_espaco
                 and m.user_id = auth.uid() and m.estado = 'ativo')
$$;
revoke execute on function public.pode_gerir_agenda_de(uuid, uuid) from public, anon;

-- Horário semanal: vários intervalos por dia (ex.: 9h–13h e 14h–18h). dia_semana: 1 = segunda … 7 = domingo.
create table public.horarios (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  membro_id uuid not null references public.membros(id) on delete cascade,
  dia_semana int not null check (dia_semana between 1 and 7),
  inicio time not null,
  fim time not null,
  check (fim > inicio)
);
create index on public.horarios (espaco_id, membro_id);
alter table public.horarios enable row level security;
create policy horarios_ler on public.horarios for select to authenticated using (public.e_membro(espaco_id));
create policy horarios_criar on public.horarios for insert to authenticated
  with check (public.pode_gerir_agenda_de(espaco_id, membro_id));
create policy horarios_alterar on public.horarios for update to authenticated
  using (public.pode_gerir_agenda_de(espaco_id, membro_id)) with check (public.pode_gerir_agenda_de(espaco_id, membro_id));
create policy horarios_apagar on public.horarios for delete to authenticated
  using (public.pode_gerir_agenda_de(espaco_id, membro_id));

-- Férias, formações, ausências pontuais.
create table public.ausencias (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  membro_id uuid not null references public.membros(id) on delete cascade,
  de timestamptz not null,
  ate timestamptz not null,
  motivo text check (length(motivo) <= 200),
  criado_em timestamptz not null default now(),
  check (ate > de)
);
create index on public.ausencias (espaco_id, de);
alter table public.ausencias enable row level security;
create policy ausencias_ler on public.ausencias for select to authenticated using (public.e_membro(espaco_id));
create policy ausencias_criar on public.ausencias for insert to authenticated
  with check (public.pode_gerir_agenda_de(espaco_id, membro_id));
create policy ausencias_apagar on public.ausencias for delete to authenticated
  using (public.pode_gerir_agenda_de(espaco_id, membro_id));

-- Membros de outro espaço não entram em horários/ausências deste.
create or replace function public.tg_membro_do_espaco()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.membros m where m.id = new.membro_id and m.espaco_id = new.espaco_id) then
    raise exception 'Profissional fora do espaço';
  end if;
  return new;
end $$;
revoke execute on function public.tg_membro_do_espaco() from public, anon, authenticated;
create trigger horarios_membro before insert or update on public.horarios
  for each row execute function public.tg_membro_do_espaco();
create trigger ausencias_membro before insert or update on public.ausencias
  for each row execute function public.tg_membro_do_espaco();

-- Chegada: a receção marca "chegou" (sala de espera) e o profissional "em consulta".
alter table public.consultas add column if not exists presenca text
  check (presenca is null or presenca in ('chegou', 'em_consulta'));
alter table public.consultas add column if not exists chegou_em timestamptz;

-- Sem sobreposições para o mesmo profissional (verificado ao marcar e ao mudar a hora).
create or replace function public.tg_consulta_sem_sobreposicao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'agendada' and (
       tg_op = 'INSERT' or new.inicio is distinct from old.inicio
       or new.duracao_min is distinct from old.duracao_min
       or new.profissional_id is distinct from old.profissional_id
       or old.estado <> 'agendada') then
    if exists (
      select 1 from public.consultas c
      where c.profissional_id = new.profissional_id and c.id <> new.id
        and c.estado in ('agendada', 'realizada')
        and c.inicio < new.inicio + make_interval(mins => new.duracao_min)
        and c.inicio + make_interval(mins => c.duracao_min) > new.inicio
    ) then
      raise exception 'Sobreposição: o profissional já tem uma consulta nesse horário';
    end if;
  end if;
  if new.estado <> 'agendada' then new.presenca := null; end if;
  if new.presenca is distinct from old.presenca and new.presenca = 'chegou' and tg_op = 'UPDATE' then
    new.chegou_em := now();
  end if;
  return new;
end $$;
revoke execute on function public.tg_consulta_sem_sobreposicao() from public, anon, authenticated;
create trigger consultas_sem_sobreposicao before insert or update on public.consultas
  for each row execute function public.tg_consulta_sem_sobreposicao();

-- Quando o utente chega, o profissional é avisado (sala de espera).
alter table public.notificacoes drop constraint if exists notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'consulta', 'analise', 'exame', 'mensagem', 'exportacao_pedido', 'exportacao_decisao', 'membro',
  'agenda_hoje', 'consulta_por_fechar', 'exame_atrasado', 'medicacao_fim', 'partilha',
  'consulta_desmarcada', 'utente_chegou'));

create or replace function public.tg_notificar_chegada()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.presenca = 'chegou' and old.presenca is distinct from 'chegou' then
    perform public.notificar_membro(new.profissional_id, 'utente_chegou', new.utente_id, new.id,
      jsonb_build_object('inicio', new.inicio));
  end if;
  return new;
end $$;
revoke execute on function public.tg_notificar_chegada() from public, anon, authenticated;
create trigger consultas_notificar_chegada after update of presenca on public.consultas
  for each row execute function public.tg_notificar_chegada();

-- A agenda e a página "Hoje" atualizam sozinhas (as regras de leitura continuam a aplicar-se).
alter publication supabase_realtime add table public.consultas;
