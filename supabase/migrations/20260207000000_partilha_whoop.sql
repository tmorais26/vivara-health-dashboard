-- Partilha dos dados da Whoop com a equipa clínica (portal do médico).
--
-- A app do utente guarda a Whoop na conta (app_whoop_registos). Ao ligar a Whoop,
-- o utente só autoriza que a Vivara RECEBA os dados. Para os profissionais verem,
-- é preciso uma segunda autorização, por ficha, que o utente pode retirar quando quiser:
--   «Autoriza [nome do médico] a ver os dados da sua Whoop (recuperação, HRV, FC em
--    repouso, SpO2, temperatura, sono, strain e treinos)? Pode deixar de partilhar a
--    qualquer momento.»
-- Com a partilha ligada, vêem os dados os profissionais clínicos que seguem a ficha
-- (segue_utente), como nas análises e na medicação. Cada alteração fica registada.

-- As tabelas da Whoop nascem na migração da app (ramo da app do utente). Ficam aqui
-- iguais, com "if not exists", para a base poder ser recriada do zero a partir deste repo.
create table if not exists public.app_whoop_ligacoes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tokens_cifrados text not null,
  scopes text not null default '',
  corpo jsonb,
  ligada_em timestamptz not null default now(),
  sincronizada_em timestamptz,
  historico_desde timestamptz,
  atualizada_em timestamptz not null default now()
);
alter table public.app_whoop_ligacoes enable row level security;
revoke all on public.app_whoop_ligacoes from anon, authenticated;

create table if not exists public.app_whoop_registos (
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('recovery', 'sleep', 'cycle', 'workout')),
  whoop_id text not null,
  inicio timestamptz not null,
  dados jsonb not null,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, tipo, whoop_id)
);
create index if not exists app_whoop_registos_user_inicio on public.app_whoop_registos (user_id, tipo, inicio desc);
alter table public.app_whoop_registos enable row level security;
revoke insert, update, delete on public.app_whoop_registos from anon, authenticated;

-- Estado atual da partilha, por ficha.
create table public.partilhas_whoop (
  utente_id uuid primary key references public.utentes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  ativa boolean not null,
  texto_aceite text,
  alterada_em timestamptz not null default now()
);
create index on public.partilhas_whoop (user_id);
alter table public.partilhas_whoop enable row level security;
revoke insert, update, delete on public.partilhas_whoop from anon, authenticated;
-- O utente vê as suas; quem segue a ficha vê se há partilha.
create policy partilhas_whoop_ler on public.partilhas_whoop for select to authenticated
  using (user_id = (select auth.uid()) or public.segue_utente(utente_id));

-- Histórico: uma linha por cada vez que o utente liga ou desliga a partilha.
create table public.partilhas_whoop_registo (
  id uuid primary key default gen_random_uuid(),
  utente_id uuid not null references public.utentes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  ativa boolean not null,
  texto_aceite text,
  em timestamptz not null default now()
);
create index on public.partilhas_whoop_registo (utente_id, em desc);
alter table public.partilhas_whoop_registo enable row level security;
revoke insert, update, delete on public.partilhas_whoop_registo from anon, authenticated;
create policy partilhas_whoop_registo_ler on public.partilhas_whoop_registo for select to authenticated
  using (user_id = (select auth.uid()));

-- Nomes dos profissionais clínicos que seguem a ficha (para o texto da autorização).
create or replace function public.profissionais_da_ficha(p_utente uuid)
returns text language sql stable security definer set search_path = public as $$
  select string_agg(coalesce(nullif(trim(mp.nome), ''), m.nome_exibicao), ', ' order by s.desde)
  from public.seguimentos s
  join public.membros m on m.id = s.membro_id
  left join public.medico_perfis mp on mp.user_id = m.user_id
  where s.utente_id = p_utente and m.estado = 'ativo' and m.funcao in ('medico', 'profissional')
$$;
revoke execute on function public.profissionais_da_ficha(uuid) from public, anon, authenticated;

-- App: as fichas ligadas à conta, com quem as segue e o estado da partilha da Whoop.
create or replace function public.partilhas_whoop_app()
returns table (utente_id uuid, espaco_nome text, profissionais text, partilhada boolean, alterada_em timestamptz)
language sql stable security definer set search_path = public as $$
  select uc.utente_id, e.nome, public.profissionais_da_ficha(uc.utente_id),
         coalesce(p.ativa, false), p.alterada_em
  from public.utente_contas uc
  join public.utentes u on u.id = uc.utente_id
  join public.espacos e on e.id = u.espaco_id
  left join public.partilhas_whoop p on p.utente_id = uc.utente_id and p.user_id = uc.user_id
  where uc.user_id = auth.uid()
  order by uc.ligado_em
$$;
revoke execute on function public.partilhas_whoop_app() from public, anon;

-- App: ligar ou desligar a partilha. Ao ligar, guarda o texto exato que o utente aceitou.
create or replace function public.definir_partilha_whoop(p_utente uuid, p_partilhar boolean, p_texto text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_texto text := nullif(trim(coalesce(p_texto, '')), '');
begin
  if auth.uid() is null then raise exception 'Sem sessão'; end if;
  if not public.e_conta_do_utente(p_utente) then return 'nao_ligada'; end if;
  if p_partilhar and v_texto is null then return 'texto_em_falta'; end if;
  if length(coalesce(v_texto, '')) > 1000 then return 'texto_em_falta'; end if;
  insert into public.partilhas_whoop (utente_id, user_id, ativa, texto_aceite, alterada_em)
  values (p_utente, auth.uid(), p_partilhar, case when p_partilhar then v_texto end, now())
  on conflict (utente_id) do update
    set user_id = excluded.user_id, ativa = excluded.ativa,
        texto_aceite = case when excluded.ativa then excluded.texto_aceite else public.partilhas_whoop.texto_aceite end,
        alterada_em = now();
  insert into public.partilhas_whoop_registo (utente_id, user_id, ativa, texto_aceite)
  values (p_utente, auth.uid(), p_partilhar, case when p_partilhar then v_texto end);
  return 'ok';
end $$;
revoke execute on function public.definir_partilha_whoop(uuid, boolean, text) from public, anon;

-- Portal: dados da Whoop de uma ficha, para quem a segue e só com a partilha ligada.
-- estado: sem_permissao | sem_app | sem_partilha | sem_dados | ok
create or replace function public.whoop_da_ficha(p_utente uuid, p_dias integer default 90)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid; p public.partilhas_whoop%rowtype; v_sinc timestamptz; v_ligada boolean;
  v_dias integer := least(greatest(coalesce(p_dias, 90), 1), 365);
  v_reg jsonb;
begin
  if auth.uid() is null or not public.segue_utente(p_utente) then
    return jsonb_build_object('estado', 'sem_permissao');
  end if;
  select user_id into v_user from public.utente_contas where utente_id = p_utente;
  if v_user is null then return jsonb_build_object('estado', 'sem_app'); end if;
  select * into p from public.partilhas_whoop where utente_id = p_utente and user_id = v_user;
  if p.utente_id is null or not p.ativa then
    return jsonb_build_object('estado', 'sem_partilha');
  end if;
  select sincronizada_em, true into v_sinc, v_ligada from public.app_whoop_ligacoes where user_id = v_user;
  select coalesce(jsonb_agg(jsonb_build_object('tipo', r.tipo, 'dados', r.dados) order by r.inicio), '[]'::jsonb)
    into v_reg
  from public.app_whoop_registos r
  where r.user_id = v_user and r.inicio >= now() - make_interval(days => v_dias + 1);
  return jsonb_build_object(
    'estado', case when jsonb_array_length(v_reg) = 0 then 'sem_dados' else 'ok' end,
    'partilhada_em', p.alterada_em,
    'ligada', coalesce(v_ligada, false),
    'sincronizada_em', v_sinc,
    'dias', v_dias,
    'registos', v_reg
  );
end $$;
revoke execute on function public.whoop_da_ficha(uuid, integer) from public, anon;
