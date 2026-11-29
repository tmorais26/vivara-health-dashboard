-- Faturação (gestão) e videoconsulta.
--
-- Faturação: tabela de serviços e preços, valor de cada consulta, pagamentos recebidos e indicadores.
-- As faturas certificadas continuam a ser emitidas num programa certificado pela AT; aqui guarda-se
-- o número dessa fatura no pagamento. Acesso: administração (dona/manager) e administrativos.
-- Os profissionais veem o preço dos serviços ao marcar, mas não os pagamentos.
--
-- Videoconsulta: link da sala por consulta, com um link pessoal por omissão (Meet, Zoom, Teams…).

-- Quem trata da faturação no espaço: administração ou administrativo.
create or replace function public.e_faturacao(p_espaco uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros m
    where m.espaco_id = p_espaco and m.user_id = auth.uid() and m.estado = 'ativo'
      and (m.papel_admin is not null or m.funcao = 'administrativo'))
$$;
revoke execute on function public.e_faturacao(uuid) from public, anon;

create table public.servicos (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  preco numeric(10, 2) not null check (preco >= 0),
  duracao_min int not null default 30 check (duracao_min between 5 and 480),
  iva_taxa numeric(4, 2) not null default 0 check (iva_taxa in (0, 6, 13, 23)),
  iva_isencao text check (length(iva_isencao) <= 200),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check (iva_taxa > 0 or iva_isencao is not null)
);
create index on public.servicos (espaco_id);
alter table public.servicos enable row level security;
create policy servicos_ler on public.servicos for select to authenticated using (public.e_membro(espaco_id));
create policy servicos_criar on public.servicos for insert to authenticated with check (public.e_admin(espaco_id));
create policy servicos_alterar on public.servicos for update to authenticated
  using (public.e_admin(espaco_id)) with check (public.e_admin(espaco_id));

alter table public.consultas add column if not exists servico_id uuid references public.servicos(id) on delete set null;
alter table public.consultas add column if not exists valor numeric(10, 2) check (valor is null or valor >= 0);
alter table public.consultas add column if not exists video_link text
  check (video_link is null or (video_link ~ '^https://\S+$' and length(video_link) <= 500));
alter table public.membros add column if not exists video_link_padrao text
  check (video_link_padrao is null or (video_link_padrao ~ '^https://\S+$' and length(video_link_padrao) <= 500));

-- Cada pessoa altera o seu próprio link de videoconsulta.
create or replace function public.definir_video_padrao(p_espaco uuid, p_link text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if nullif(trim(p_link), '') is not null and (trim(p_link) !~ '^https://\S+$' or length(trim(p_link)) > 500) then
    raise exception 'Link inválido';
  end if;
  update public.membros set video_link_padrao = nullif(trim(p_link), '')
  where espaco_id = p_espaco and user_id = auth.uid() and estado = 'ativo';
end $$;
revoke execute on function public.definir_video_padrao(uuid, text) from public, anon;

create table public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  utente_id uuid not null references public.utentes(id) on delete cascade,
  consulta_id uuid references public.consultas(id) on delete set null,
  registado_por uuid not null references public.membros(id),
  valor numeric(10, 2) not null check (valor > 0),
  metodo text not null check (metodo in ('numerario', 'multibanco', 'mbway', 'cartao', 'transferencia', 'seguro', 'outro')),
  recebido_em date not null default current_date,
  fatura_ref text check (length(fatura_ref) <= 60),
  nota text check (length(nota) <= 500),
  estado text not null default 'valido' check (estado in ('valido', 'anulado')),
  anulado_motivo text check (length(anulado_motivo) <= 500),
  criado_em timestamptz not null default now()
);
create index on public.pagamentos (espaco_id, recebido_em desc);
create index on public.pagamentos (consulta_id);
alter table public.pagamentos enable row level security;

create trigger pagamentos_mesmo_espaco before insert or update on public.pagamentos
  for each row execute function public.tg_mesmo_espaco();
create trigger pagamentos_espaco_imutavel before update on public.pagamentos
  for each row execute function public.tg_espaco_imutavel();

create policy pagamentos_ler on public.pagamentos for select to authenticated using (public.e_faturacao(espaco_id));
create policy pagamentos_criar on public.pagamentos for insert to authenticated
  with check (public.e_faturacao(espaco_id) and registado_por = (public.meu_membro(espaco_id)).id);
create policy pagamentos_alterar on public.pagamentos for update to authenticated
  using (public.e_faturacao(espaco_id)) with check (public.e_faturacao(espaco_id));
-- Sem DELETE: um pagamento errado anula-se, com motivo.

-- Um pagamento só pode ser anulado: valor, data, consulta e quem registou ficam como estavam.
create or replace function public.tg_pagamento_so_anula()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.valor <> old.valor or new.metodo <> old.metodo or new.recebido_em <> old.recebido_em
     or new.consulta_id is distinct from old.consulta_id or new.utente_id <> old.utente_id
     or new.registado_por <> old.registado_por or (old.estado = 'anulado' and new.estado <> 'anulado') then
    raise exception 'Um pagamento registado não se altera; anule-o e registe outro.';
  end if;
  return new;
end $$;
revoke execute on function public.tg_pagamento_so_anula() from public, anon, authenticated;
create trigger pagamentos_so_anula before update on public.pagamentos
  for each row execute function public.tg_pagamento_so_anula();

create or replace function public.tg_auditar_pagamento()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (new.espaco_id, auth.uid(), 'pagamento_' || lower(tg_op), new.id::text,
          jsonb_build_object('valor', new.valor, 'estado', new.estado, 'fatura', new.fatura_ref));
  return new;
end $$;
revoke execute on function public.tg_auditar_pagamento() from public, anon, authenticated;
create trigger pagamentos_auditar after insert or update on public.pagamentos
  for each row execute function public.tg_auditar_pagamento();

-- Indicadores de um período (só faturação). Datas em Lisboa.
create or replace function public.resumo_faturacao(p_espaco uuid, p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.e_faturacao(p_espaco) then raise exception 'Sem acesso à faturação'; end if;
  with c as (
    select c.*, (c.inicio at time zone 'Europe/Lisbon')::date as dia from public.consultas c
    where c.espaco_id = p_espaco and (c.inicio at time zone 'Europe/Lisbon')::date between p_de and p_ate
  ), p as (
    select * from public.pagamentos where espaco_id = p_espaco and estado = 'valido' and recebido_em between p_de and p_ate
  ), pagas as (
    select consulta_id, sum(valor) total from public.pagamentos
    where espaco_id = p_espaco and estado = 'valido' and consulta_id is not null group by consulta_id
  )
  select jsonb_build_object(
    'recebido', coalesce((select sum(valor) from p), 0),
    'pagamentos', (select count(*) from p),
    'realizadas', (select count(*) from c where estado = 'realizada'),
    'faltas', (select count(*) from c where estado = 'falta'),
    'canceladas', (select count(*) from c where estado = 'cancelada'),
    'por_receber', coalesce((select sum(greatest(c.valor - coalesce(pg.total, 0), 0)) from c
                             left join pagas pg on pg.consulta_id = c.id
                             where c.estado = 'realizada' and c.valor is not null), 0),
    'por_metodo', coalesce((select jsonb_object_agg(metodo, total) from (select metodo, sum(valor) total from p group by metodo) x), '{}'::jsonb),
    'por_profissional', coalesce((select jsonb_agg(jsonb_build_object('nome', m.nome_exibicao, 'consultas', x.n, 'valor', x.v) order by x.v desc nulls last)
       from (select profissional_id, count(*) n, sum(valor) v from c where estado = 'realizada' group by profissional_id) x
       join public.membros m on m.id = x.profissional_id), '[]'::jsonb),
    'por_servico', coalesce((select jsonb_agg(jsonb_build_object('nome', coalesce(s.nome, '—'), 'consultas', x.n, 'valor', x.v) order by x.v desc nulls last)
       from (select servico_id, count(*) n, sum(valor) v from c where estado = 'realizada' group by servico_id) x
       left join public.servicos s on s.id = x.servico_id), '[]'::jsonb),
    'por_mes', coalesce((select jsonb_agg(jsonb_build_object('mes', mes, 'valor', v) order by mes)
       from (select to_char(recebido_em, 'YYYY-MM') mes, sum(valor) v from p group by 1) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke execute on function public.resumo_faturacao(uuid, date, date) from public, anon;
