-- Calendário externo (fase 1, por ligação iCal), para quem já usa o Google Calendar, o Outlook
-- ou o Calendário da Apple.
--
-- 1) Do calendário externo para a Vivara: o profissional cola o endereço secreto iCal do seu
--    calendário. O servidor lê-o (só endereços dos fornecedores conhecidos) e guarda apenas os
--    intervalos ocupados — sem títulos, locais nem descrições. Esses intervalos aparecem na
--    agenda e deixam de ser oferecidos como vagas (marcação online, alterações pela app e
--    «próxima vaga livre»). Não impedem que o próprio marque por cima, se quiser.
-- 2) Da Vivara para o calendário externo: uma ligação privada (token) com as consultas do
--    profissional, sem nomes de utentes; as iniciais só se o próprio as ligar.

create table public.calendarios_externos (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  membro_id uuid not null references public.membros(id) on delete cascade,
  nome text check (nome is null or length(nome) <= 80),
  url text not null check (url ~ '^https://' and length(url) <= 2000),
  ultima_sincronizacao timestamptz,
  ultimo_erro text,
  n_ocupacoes int not null default 0,
  criado_em timestamptz not null default now(),
  unique (membro_id, url)
);
alter table public.calendarios_externos enable row level security;
-- O endereço é secreto: só o próprio profissional o vê e altera.
create policy calext_ler on public.calendarios_externos for select to authenticated
  using (membro_id = (public.meu_membro(espaco_id)).id);
create policy calext_criar on public.calendarios_externos for insert to authenticated
  with check (membro_id = (public.meu_membro(espaco_id)).id);
create policy calext_alterar on public.calendarios_externos for update to authenticated
  using (membro_id = (public.meu_membro(espaco_id)).id)
  with check (membro_id = (public.meu_membro(espaco_id)).id);
create policy calext_apagar on public.calendarios_externos for delete to authenticated
  using (membro_id = (public.meu_membro(espaco_id)).id);
create policy exige_2fa on public.calendarios_externos as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Intervalos ocupados lidos do calendário externo. Só o servidor escreve.
create table public.ocupacoes_externas (
  id uuid primary key default gen_random_uuid(),
  calendario_id uuid not null references public.calendarios_externos(id) on delete cascade,
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  membro_id uuid not null references public.membros(id) on delete cascade,
  de timestamptz not null,
  ate timestamptz not null,
  check (ate > de)
);
create index on public.ocupacoes_externas (membro_id, de);
create index on public.ocupacoes_externas (calendario_id);
alter table public.ocupacoes_externas enable row level security;
-- Quem vê a agenda do espaço vê que há um compromisso (só a hora, nunca o quê).
create policy ocupext_ler on public.ocupacoes_externas for select to authenticated
  using (public.e_membro(espaco_id));
create policy exige_2fa on public.ocupacoes_externas as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Ligação privada com as consultas, para subscrever no calendário externo.
create table public.feeds_calendario (
  membro_id uuid primary key references public.membros(id) on delete cascade,
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  iniciais boolean not null default false,
  criado_em timestamptz not null default now()
);
alter table public.feeds_calendario enable row level security;
create policy feedcal_ler on public.feeds_calendario for select to authenticated
  using (membro_id = (public.meu_membro(espaco_id)).id);
create policy feedcal_criar on public.feeds_calendario for insert to authenticated
  with check (membro_id = (public.meu_membro(espaco_id)).id);
create policy feedcal_alterar on public.feeds_calendario for update to authenticated
  using (membro_id = (public.meu_membro(espaco_id)).id)
  with check (membro_id = (public.meu_membro(espaco_id)).id);
create policy feedcal_apagar on public.feeds_calendario for delete to authenticated
  using (membro_id = (public.meu_membro(espaco_id)).id);
create policy exige_2fa on public.feeds_calendario as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Conteúdo da ligação privada (chamada pelo servidor, sem sessão): consultas agendadas ou
-- realizadas dos últimos 30 dias e dos próximos 180, sem dados de saúde.
create or replace function public.feed_calendario(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'espaco', e.nome,
    'profissional', m.nome_exibicao,
    'consultas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'inicio', c.inicio, 'duracao', c.duracao_min, 'tipo', c.tipo,
        'estado', c.estado, 'atualizado', coalesce(c.confirmacao_em, c.criado_em),
        'iniciais', case when f.iniciais then
          upper(left(trim(u.nome), 1)) || '.' ||
          case when trim(u.nome) ~ '\s' then upper(left(regexp_replace(trim(u.nome), '^.*\s', ''), 1)) || '.' else '' end
        end) order by c.inicio)
      from public.consultas c join public.utentes u on u.id = c.utente_id
      where c.profissional_id = m.id and c.estado in ('agendada', 'realizada')
        and c.inicio > now() - interval '30 days' and c.inicio < now() + interval '180 days'),
      '[]'::jsonb))
  from public.feeds_calendario f
  join public.membros m on m.id = f.membro_id and m.estado = 'ativo'
  join public.espacos e on e.id = f.espaco_id
  where f.token = p_token
$$;
revoke execute on function public.feed_calendario(uuid) from public, authenticated;
grant execute on function public.feed_calendario(uuid) to anon;

-- Vagas livres: passam a evitar também os intervalos ocupados no calendário externo.
create or replace function public.vagas_livres(p_espaco uuid, p_profissional uuid, p_duracao int,
                                                p_de date, p_ate date, p_antecedencia_h int)
returns table (inicio timestamptz)
language sql stable security definer set search_path = public as $$
  with dias as (
    select d::date as dia from generate_series(p_de, p_ate, interval '1 day') d
  ), janelas as (
    select (dias.dia + h.inicio) at time zone 'Europe/Lisbon' as de,
           (dias.dia + h.fim) at time zone 'Europe/Lisbon' as ate
    from dias join public.horarios h
      on h.membro_id = p_profissional and h.espaco_id = p_espaco
     and h.dia_semana = extract(isodow from dias.dia)::int
  ), candidatos as (
    select generate_series(j.de, j.ate - make_interval(mins => p_duracao), interval '15 minutes') as inicio
    from janelas j
  )
  select c.inicio from candidatos c
  where c.inicio >= now() + make_interval(hours => p_antecedencia_h)
    and not exists (select 1 from public.ausencias a where a.membro_id = p_profissional
                    and a.de < c.inicio + make_interval(mins => p_duracao) and a.ate > c.inicio)
    and not exists (select 1 from public.ocupacoes_externas o where o.membro_id = p_profissional
                    and o.de < c.inicio + make_interval(mins => p_duracao) and o.ate > c.inicio)
    and not exists (select 1 from public.consultas x where x.profissional_id = p_profissional
                    and x.estado in ('agendada', 'realizada')
                    and x.inicio < c.inicio + make_interval(mins => p_duracao)
                    and x.inicio + make_interval(mins => x.duracao_min) > c.inicio)
    and not exists (select 1 from public.marcacoes_online m where m.profissional_id = p_profissional
                    and m.estado = 'pendente'
                    and m.inicio < c.inicio + make_interval(mins => p_duracao)
                    and m.inicio + make_interval(mins => m.duracao_min) > c.inicio)
  order by 1
$$;
revoke execute on function public.vagas_livres(uuid, uuid, int, date, date, int) from public, anon, authenticated;
