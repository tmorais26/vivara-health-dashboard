-- Confirmação de presença na véspera e lista de espera.
--
-- O lembrete por email leva uma ligação pessoal (token impossível de adivinhar) para uma página
-- pública onde o utente confirma ou diz que não pode ir. A página só mostra o primeiro nome, a data,
-- a hora, o local e o profissional — nada clínico. Se o utente não puder ir, a consulta é cancelada,
-- o profissional e a receção são avisados e a vaga pode ser oferecida a quem está na lista de espera.

alter table public.consultas add column if not exists confirmacao text not null default 'pendente'
  check (confirmacao in ('pendente', 'confirmada', 'nao_vem'));
alter table public.consultas add column if not exists confirmacao_em timestamptz;
alter table public.consultas add column if not exists confirmacao_token uuid not null default gen_random_uuid();
create unique index if not exists consultas_confirmacao_token_idx on public.consultas (confirmacao_token);

-- Se a consulta muda de hora, volta a precisar de lembrete e de confirmação.
create or replace function public.tg_consulta_reagendada()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.inicio is distinct from old.inicio then
    new.lembrete_enviado_em := null;
    new.confirmacao := 'pendente';
    new.confirmacao_em := null;
  end if;
  return new;
end $$;
revoke execute on function public.tg_consulta_reagendada() from public, anon, authenticated;

alter table public.notificacoes drop constraint if exists notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'consulta', 'analise', 'exame', 'mensagem', 'exportacao_pedido', 'exportacao_decisao', 'membro',
  'agenda_hoje', 'consulta_por_fechar', 'exame_atrasado', 'medicacao_fim', 'partilha',
  'consulta_desmarcada'));

-- Lista de espera: utentes que querem uma vaga mais cedo (com um profissional ou com qualquer um).
create table public.lista_espera (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  utente_id uuid not null references public.utentes(id) on delete cascade,
  profissional_id uuid references public.membros(id) on delete set null,
  nota text check (length(nota) <= 300),
  estado text not null default 'ativo' check (estado in ('ativo', 'marcado', 'removido')),
  criado_por uuid not null references public.membros(id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index on public.lista_espera (espaco_id, estado, criado_em);
alter table public.lista_espera enable row level security;
create trigger lista_espera_mesmo_espaco before insert or update on public.lista_espera
  for each row execute function public.tg_mesmo_espaco();
create trigger lista_espera_espaco_imutavel before update on public.lista_espera
  for each row execute function public.tg_espaco_imutavel();
create policy lista_espera_ler on public.lista_espera for select to authenticated
  using (public.e_membro(espaco_id));
create policy lista_espera_criar on public.lista_espera for insert to authenticated
  with check (public.e_membro(espaco_id) and criado_por = (public.meu_membro(espaco_id)).id);
create policy lista_espera_alterar on public.lista_espera for update to authenticated
  using (public.e_membro(espaco_id)) with check (public.e_membro(espaco_id));
-- Sem DELETE: sai da lista como "removido" ou "marcado".

-- Quando se marca consulta a um utente que está na lista de espera, sai da lista.
create or replace function public.tg_consulta_sai_lista_espera()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.lista_espera set estado = 'marcado', atualizado_em = now()
  where espaco_id = new.espaco_id and utente_id = new.utente_id and estado = 'ativo'
    and (profissional_id is null or profissional_id = new.profissional_id);
  return new;
end $$;
revoke execute on function public.tg_consulta_sai_lista_espera() from public, anon, authenticated;
create trigger consultas_sai_lista_espera after insert on public.consultas
  for each row execute function public.tg_consulta_sai_lista_espera();

-- Página pública de confirmação: só a quem tem a ligação, e só dados não clínicos.
create or replace function public.consulta_por_token(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'inicio', c.inicio, 'duracao_min', c.duracao_min, 'tipo', c.tipo, 'estado', c.estado,
    'confirmacao', c.confirmacao, 'passou', c.inicio < now(),
    'utente', split_part(trim(u.nome), ' ', 1), 'espaco', e.nome, 'profissional', m.nome_exibicao)
  from public.consultas c
  join public.utentes u on u.id = c.utente_id
  join public.espacos e on e.id = c.espaco_id
  join public.membros m on m.id = c.profissional_id
  where c.confirmacao_token = p_token
$$;
revoke execute on function public.consulta_por_token(uuid) from public;
grant execute on function public.consulta_por_token(uuid) to anon, authenticated;

create or replace function public.responder_confirmacao(p_token uuid, p_vem boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.consultas; v_membro uuid; v_espera int;
begin
  select * into c from public.consultas where confirmacao_token = p_token for update;
  if not found then raise exception 'Ligação inválida'; end if;
  if c.inicio < now() then raise exception 'Esta consulta já passou'; end if;
  if c.estado <> 'agendada' then return public.consulta_por_token(p_token); end if;

  if p_vem then
    update public.consultas set confirmacao = 'confirmada', confirmacao_em = now() where id = c.id;
  else
    update public.consultas set confirmacao = 'nao_vem', confirmacao_em = now(), estado = 'cancelada'
    where id = c.id;
    select count(*) into v_espera from public.lista_espera
    where espaco_id = c.espaco_id and estado = 'ativo'
      and (profissional_id is null or profissional_id = c.profissional_id);
    -- Avisa o profissional e quem trata da agenda (administração e administrativos).
    for v_membro in
      select m.id from public.membros m
      where m.espaco_id = c.espaco_id and m.estado = 'ativo'
        and (m.id = c.profissional_id or m.papel_admin is not null or m.funcao = 'administrativo')
    loop
      perform public.notificar_membro(v_membro, 'consulta_desmarcada', c.utente_id, c.id,
        jsonb_build_object('inicio', c.inicio, 'espera', v_espera));
    end loop;
  end if;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (c.espaco_id, null, case when p_vem then 'consulta_confirmada_utente' else 'consulta_desmarcada_utente' end,
          c.id::text, jsonb_build_object('inicio', c.inicio));
  return public.consulta_por_token(p_token);
end $$;
revoke execute on function public.responder_confirmacao(uuid, boolean) from public;
grant execute on function public.responder_confirmacao(uuid, boolean) to anon, authenticated;
