-- Gestão administrativa e financeira (back-office):
--   1) conta corrente do utente (consultas realizadas e outros débitos vs. pagamentos);
--   2) folha de caixa diária (fundo, recebimentos por método, movimentos, contagem e fecho);
--   3) fornecedores e despesas/compras (com IVA, pagas ou por pagar);
--   4) comissões dos prestadores (regras por profissional/serviço, mapa e pagamentos com retenção).
-- Acesso: faturação (administração + administrativos) para o dia a dia; comissões e prestadores só
-- administração (cada profissional vê os seus pagamentos). Nada se apaga: anula-se, com registo.

-- 1) Outros débitos do utente (relatórios, produtos, tratamentos sem consulta…).
create table public.itens_cobranca (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  utente_id uuid not null references public.utentes(id) on delete cascade,
  servico_id uuid references public.servicos(id) on delete set null,
  descricao text not null check (length(trim(descricao)) between 1 and 200),
  valor numeric(10, 2) not null check (valor > 0),
  data date not null default current_date,
  estado text not null default 'valido' check (estado in ('valido', 'anulado')),
  criado_por uuid not null references public.membros(id),
  criado_em timestamptz not null default now()
);
create index on public.itens_cobranca (utente_id);
alter table public.itens_cobranca enable row level security;
create trigger itens_cobranca_mesmo_espaco before insert or update on public.itens_cobranca
  for each row execute function public.tg_mesmo_espaco();
create policy itens_ler on public.itens_cobranca for select to authenticated using (public.e_faturacao(espaco_id));
create policy itens_criar on public.itens_cobranca for insert to authenticated
  with check (public.e_faturacao(espaco_id) and criado_por = (public.meu_membro(espaco_id)).id);
create policy itens_alterar on public.itens_cobranca for update to authenticated
  using (public.e_faturacao(espaco_id)) with check (public.e_faturacao(espaco_id));

create or replace function public.tg_item_so_anula()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.valor <> old.valor or new.utente_id <> old.utente_id or new.data <> old.data
     or new.descricao <> old.descricao or (old.estado = 'anulado' and new.estado <> 'anulado') then
    raise exception 'Um débito registado não se altera; anule-o e registe outro.';
  end if;
  return new;
end $$;
revoke execute on function public.tg_item_so_anula() from public, anon, authenticated;
create trigger itens_so_anula before update on public.itens_cobranca
  for each row execute function public.tg_item_so_anula();

alter table public.pagamentos add column if not exists item_id uuid references public.itens_cobranca(id) on delete set null;

-- Conta corrente: movimentos e saldo de um utente.
create or replace function public.conta_corrente(p_utente uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_espaco uuid; r jsonb;
begin
  select espaco_id into v_espaco from public.utentes where id = p_utente;
  if v_espaco is null or not public.e_faturacao(v_espaco) then raise exception 'Sem acesso à faturação'; end if;
  with mov as (
    select c.inicio::date as data, 'consulta' as tipo, c.id as ref,
           coalesce(s.nome, 'Consulta') as descricao, c.valor as debito, null::numeric as credito
    from public.consultas c left join public.servicos s on s.id = c.servico_id
    where c.utente_id = p_utente and c.estado = 'realizada' and c.valor is not null and c.valor > 0
    union all
    select i.data, 'item', i.id, i.descricao, i.valor, null
    from public.itens_cobranca i where i.utente_id = p_utente and i.estado = 'valido'
    union all
    select p.recebido_em, 'pagamento', p.id,
           p.metodo || coalesce(' · ' || p.fatura_ref, ''), null, p.valor
    from public.pagamentos p where p.utente_id = p_utente and p.estado = 'valido'
  )
  select jsonb_build_object(
    'movimentos', coalesce((select jsonb_agg(to_jsonb(m) order by m.data, m.tipo) from mov m), '[]'::jsonb),
    'debito', coalesce((select sum(debito) from mov), 0),
    'credito', coalesce((select sum(credito) from mov), 0)
  ) into r;
  return r;
end $$;
revoke execute on function public.conta_corrente(uuid) from public, anon;

-- 2) Folha de caixa diária.
create table public.caixas (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  dia date not null,
  fundo_inicial numeric(10, 2) not null default 0 check (fundo_inicial >= 0),
  aberta_por uuid not null references public.membros(id),
  aberta_em timestamptz not null default now(),
  contado_numerario numeric(10, 2) check (contado_numerario >= 0),
  notas text check (length(notas) <= 500),
  fechada_por uuid references public.membros(id),
  fechada_em timestamptz,
  unique (espaco_id, dia)
);
alter table public.caixas enable row level security;
create policy caixas_ler on public.caixas for select to authenticated using (public.e_faturacao(espaco_id));
create policy caixas_abrir on public.caixas for insert to authenticated
  with check (public.e_faturacao(espaco_id) and aberta_por = (public.meu_membro(espaco_id)).id);
create policy caixas_alterar on public.caixas for update to authenticated
  using (public.e_faturacao(espaco_id)) with check (public.e_faturacao(espaco_id));

-- Uma caixa fechada só a administração reabre.
create or replace function public.tg_caixa_fechada()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.fechada_em is not null and not public.e_admin(old.espaco_id) then
    raise exception 'A caixa deste dia já foi fechada; só a administração a pode reabrir.';
  end if;
  if new.dia <> old.dia or new.espaco_id <> old.espaco_id then raise exception 'Não é possível mudar o dia da caixa'; end if;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (new.espaco_id, auth.uid(),
          case when new.fechada_em is not null and old.fechada_em is null then 'caixa_fechada'
               when new.fechada_em is null and old.fechada_em is not null then 'caixa_reaberta'
               else 'caixa_alterada' end,
          new.id::text, jsonb_build_object('dia', new.dia, 'contado', new.contado_numerario));
  return new;
end $$;
revoke execute on function public.tg_caixa_fechada() from public, anon, authenticated;
create trigger caixas_fechada before update on public.caixas
  for each row execute function public.tg_caixa_fechada();

-- Entradas e saídas de caixa que não são pagamentos de utentes (troco, compras em numerário…).
create table public.movimentos_caixa (
  id uuid primary key default gen_random_uuid(),
  caixa_id uuid not null references public.caixas(id) on delete cascade,
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  tipo text not null check (tipo in ('entrada', 'saida')),
  metodo text not null default 'numerario' check (metodo in ('numerario', 'multibanco', 'mbway', 'cartao', 'transferencia', 'outro')),
  valor numeric(10, 2) not null check (valor > 0),
  descricao text not null check (length(trim(descricao)) between 1 and 200),
  criado_por uuid not null references public.membros(id),
  criado_em timestamptz not null default now()
);
create index on public.movimentos_caixa (caixa_id);
alter table public.movimentos_caixa enable row level security;
create policy movcaixa_ler on public.movimentos_caixa for select to authenticated using (public.e_faturacao(espaco_id));
create policy movcaixa_criar on public.movimentos_caixa for insert to authenticated
  with check (public.e_faturacao(espaco_id) and criado_por = (public.meu_membro(espaco_id)).id);

create or replace function public.tg_movimento_caixa_aberta()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.caixas c where c.id = new.caixa_id and c.espaco_id = new.espaco_id and c.fechada_em is null) then
    raise exception 'A caixa está fechada ou não pertence a este espaço.';
  end if;
  return new;
end $$;
revoke execute on function public.tg_movimento_caixa_aberta() from public, anon, authenticated;
create trigger movimentos_caixa_aberta before insert on public.movimentos_caixa
  for each row execute function public.tg_movimento_caixa_aberta();

-- Não se registam pagamentos num dia com a caixa fechada.
create or replace function public.tg_pagamento_caixa_aberta()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.caixas c where c.espaco_id = new.espaco_id and c.dia = new.recebido_em and c.fechada_em is not null) then
    raise exception 'A caixa desse dia já foi fechada.';
  end if;
  return new;
end $$;
revoke execute on function public.tg_pagamento_caixa_aberta() from public, anon, authenticated;
create trigger pagamentos_caixa_aberta before insert on public.pagamentos
  for each row execute function public.tg_pagamento_caixa_aberta();

-- 3) Fornecedores e despesas.
create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  nif text check (nif is null or nif ~ '^[0-9A-Za-z]{5,20}$'),
  email text check (length(email) <= 200),
  telefone text check (length(telefone) <= 40),
  categoria text check (length(categoria) <= 60),
  notas text check (length(notas) <= 500),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create index on public.fornecedores (espaco_id);
alter table public.fornecedores enable row level security;
create policy fornecedores_ler on public.fornecedores for select to authenticated using (public.e_faturacao(espaco_id));
create policy fornecedores_criar on public.fornecedores for insert to authenticated with check (public.e_faturacao(espaco_id));
create policy fornecedores_alterar on public.fornecedores for update to authenticated
  using (public.e_faturacao(espaco_id)) with check (public.e_faturacao(espaco_id));

create table public.despesas (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  fornecedor_id uuid references public.fornecedores(id) on delete set null,
  data date not null default current_date,
  descricao text not null check (length(trim(descricao)) between 1 and 200),
  categoria text not null check (categoria in ('renda', 'material_clinico', 'consumiveis', 'equipamento',
    'servicos', 'pessoal', 'software', 'marketing', 'impostos', 'outros')),
  base numeric(10, 2) not null check (base >= 0),
  iva_taxa numeric(4, 2) not null default 23 check (iva_taxa in (0, 6, 13, 23)),
  iva numeric(10, 2) not null check (iva >= 0),
  documento_ref text check (length(documento_ref) <= 60),
  vencimento date,
  estado text not null default 'por_pagar' check (estado in ('por_pagar', 'paga', 'anulada')),
  pago_em date,
  metodo text check (metodo in ('numerario', 'multibanco', 'mbway', 'cartao', 'transferencia', 'debito_direto', 'outro')),
  criado_por uuid not null references public.membros(id),
  criado_em timestamptz not null default now(),
  check (estado <> 'paga' or pago_em is not null)
);
create index on public.despesas (espaco_id, data desc);
alter table public.despesas enable row level security;
create policy despesas_ler on public.despesas for select to authenticated using (public.e_faturacao(espaco_id));
create policy despesas_criar on public.despesas for insert to authenticated
  with check (public.e_faturacao(espaco_id) and criado_por = (public.meu_membro(espaco_id)).id);
create policy despesas_alterar on public.despesas for update to authenticated
  using (public.e_faturacao(espaco_id)) with check (public.e_faturacao(espaco_id));

create or replace function public.tg_despesa_controlo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if old.estado = 'anulada' then raise exception 'Despesa anulada não se altera.'; end if;
    if new.base <> old.base or new.iva <> old.iva or new.data <> old.data then
      raise exception 'Valores de uma despesa registada não se alteram; anule-a e registe outra.';
    end if;
  end if;
  if new.fornecedor_id is not null and not exists (
    select 1 from public.fornecedores f where f.id = new.fornecedor_id and f.espaco_id = new.espaco_id) then
    raise exception 'Fornecedor fora do espaço';
  end if;
  insert into public.auditoria (espaco_id, user_id, acao, alvo, detalhe)
  values (new.espaco_id, auth.uid(), 'despesa_' || lower(tg_op), new.id::text,
          jsonb_build_object('total', new.base + new.iva, 'estado', new.estado));
  return new;
end $$;
revoke execute on function public.tg_despesa_controlo() from public, anon, authenticated;
create trigger despesas_controlo before insert or update on public.despesas
  for each row execute function public.tg_despesa_controlo();

-- 4) Comissões dos prestadores.
create table public.comissoes_regras (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  membro_id uuid not null references public.membros(id) on delete cascade,
  servico_id uuid references public.servicos(id) on delete cascade, -- null = todos os serviços
  tipo text not null check (tipo in ('percentagem', 'fixo')),
  valor numeric(10, 2) not null check (valor >= 0),
  check (tipo <> 'percentagem' or valor <= 100)
);
create unique index comissoes_regras_unica on public.comissoes_regras (membro_id, coalesce(servico_id, '00000000-0000-0000-0000-000000000000'::uuid));
alter table public.comissoes_regras enable row level security;
create policy comregras_ler on public.comissoes_regras for select to authenticated
  using (public.e_admin(espaco_id) or membro_id = (public.meu_membro(espaco_id)).id);
create policy comregras_criar on public.comissoes_regras for insert to authenticated with check (public.e_admin(espaco_id));
create policy comregras_alterar on public.comissoes_regras for update to authenticated
  using (public.e_admin(espaco_id)) with check (public.e_admin(espaco_id));
create policy comregras_apagar on public.comissoes_regras for delete to authenticated using (public.e_admin(espaco_id));
create trigger comissoes_regras_membro before insert or update on public.comissoes_regras
  for each row execute function public.tg_membro_do_espaco();

-- Retenção na fonte do prestador (trabalho independente). A taxa é confirmada com o contabilista.
create table public.prestadores (
  membro_id uuid primary key references public.membros(id) on delete cascade,
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  retencao_pct numeric(5, 2) not null default 0 check (retencao_pct between 0 and 50),
  notas text check (length(notas) <= 300)
);
alter table public.prestadores enable row level security;
create policy prestadores_ler on public.prestadores for select to authenticated
  using (public.e_admin(espaco_id) or membro_id = (public.meu_membro(espaco_id)).id);
create policy prestadores_criar on public.prestadores for insert to authenticated with check (public.e_admin(espaco_id));
create policy prestadores_alterar on public.prestadores for update to authenticated
  using (public.e_admin(espaco_id)) with check (public.e_admin(espaco_id));
create trigger prestadores_membro before insert or update on public.prestadores
  for each row execute function public.tg_membro_do_espaco();

create table public.pagamentos_prestadores (
  id uuid primary key default gen_random_uuid(),
  espaco_id uuid not null references public.espacos(id) on delete cascade,
  membro_id uuid not null references public.membros(id),
  periodo_de date not null,
  periodo_ate date not null,
  bruto numeric(10, 2) not null check (bruto >= 0),
  retencao numeric(10, 2) not null default 0 check (retencao >= 0),
  liquido numeric(10, 2) not null check (liquido >= 0),
  pago_em date not null default current_date,
  referencia text check (length(referencia) <= 60),
  estado text not null default 'valido' check (estado in ('valido', 'anulado')),
  registado_por uuid not null references public.membros(id),
  criado_em timestamptz not null default now(),
  check (periodo_ate >= periodo_de),
  check (abs(bruto - retencao - liquido) < 0.01)
);
alter table public.pagamentos_prestadores enable row level security;
create policy pagprest_ler on public.pagamentos_prestadores for select to authenticated
  using (public.e_admin(espaco_id) or membro_id = (public.meu_membro(espaco_id)).id);
create policy pagprest_criar on public.pagamentos_prestadores for insert to authenticated
  with check (public.e_admin(espaco_id) and registado_por = (public.meu_membro(espaco_id)).id);
create policy pagprest_alterar on public.pagamentos_prestadores for update to authenticated
  using (public.e_admin(espaco_id)) with check (public.e_admin(espaco_id));
create trigger pagprest_membro before insert or update on public.pagamentos_prestadores
  for each row execute function public.tg_membro_do_espaco();

-- Mapa de comissões de um período: por profissional, a partir das consultas realizadas.
-- A administração vê todos; cada profissional vê só o seu.
create or replace function public.mapa_comissoes(p_espaco uuid, p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_admin boolean := public.e_admin(p_espaco); v_eu uuid := (public.meu_membro(p_espaco)).id; r jsonb;
begin
  if not v_admin and v_eu is null then raise exception 'Sem acesso'; end if;
  with c as (
    select c.id, c.profissional_id, c.servico_id, coalesce(c.valor, 0) as valor
    from public.consultas c
    where c.espaco_id = p_espaco and c.estado = 'realizada'
      and (c.inicio at time zone 'Europe/Lisbon')::date between p_de and p_ate
      and (v_admin or c.profissional_id = v_eu)
  ), calc as (
    select c.*, coalesce(re.tipo, rg.tipo) as tipo, coalesce(re.valor, rg.valor) as regra,
      case coalesce(re.tipo, rg.tipo)
        when 'percentagem' then round(c.valor * coalesce(re.valor, rg.valor) / 100, 2)
        when 'fixo' then coalesce(re.valor, rg.valor)
        else 0 end as comissao,
      coalesce((select sum(p.valor) from public.pagamentos p where p.consulta_id = c.id and p.estado = 'valido'), 0) as recebido
    from c
    left join public.comissoes_regras re on re.membro_id = c.profissional_id and re.servico_id = c.servico_id
    left join public.comissoes_regras rg on rg.membro_id = c.profissional_id and rg.servico_id is null
  ), por as (
    select profissional_id, count(*) n, sum(valor) faturado, sum(recebido) recebido, sum(comissao) comissao,
           bool_or(tipo is null) sem_regra
    from calc group by profissional_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'membro_id', m.id, 'nome', m.nome_exibicao, 'consultas', por.n, 'faturado', por.faturado,
      'recebido', por.recebido, 'comissao', por.comissao, 'sem_regra', por.sem_regra,
      'retencao_pct', coalesce(pr.retencao_pct, 0),
      'retencao', round(por.comissao * coalesce(pr.retencao_pct, 0) / 100, 2),
      'pago', coalesce((select sum(pp.bruto) from public.pagamentos_prestadores pp
                        where pp.membro_id = m.id and pp.estado = 'valido'
                          and pp.periodo_de >= p_de and pp.periodo_ate <= p_ate), 0)
    ) order by m.nome_exibicao), '[]'::jsonb)
  into r
  from por join public.membros m on m.id = por.profissional_id
  left join public.prestadores pr on pr.membro_id = m.id;
  return r;
end $$;
revoke execute on function public.mapa_comissoes(uuid, date, date) from public, anon;

-- Relatório financeiro de um período (só administração): receitas, IVA estimado, despesas,
-- IVA dedutível, retenções e resultado de caixa. Valores fiscais oficiais: programa certificado.
create or replace function public.relatorio_financeiro(p_espaco uuid, p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.e_admin(p_espaco) then raise exception 'Só a administração'; end if;
  with p as (
    select p.*, s.iva_taxa, s.iva_isencao
    from public.pagamentos p
    left join public.consultas c on c.id = p.consulta_id
    left join public.servicos s on s.id = c.servico_id
    where p.espaco_id = p_espaco and p.estado = 'valido' and p.recebido_em between p_de and p_ate
  ), d as (
    select * from public.despesas where espaco_id = p_espaco and estado <> 'anulada' and data between p_de and p_ate
  ), pp as (
    select * from public.pagamentos_prestadores where espaco_id = p_espaco and estado = 'valido' and pago_em between p_de and p_ate
  )
  select jsonb_build_object(
    'recebido', coalesce((select sum(valor) from p), 0),
    'iva_liquidado', coalesce((select sum(round(valor * coalesce(iva_taxa, 0) / (100 + coalesce(iva_taxa, 0)), 2)) from p), 0),
    'recebido_isento', coalesce((select sum(valor) from p where coalesce(iva_taxa, 0) = 0), 0),
    'por_taxa', coalesce((select jsonb_object_agg(taxa, total) from
                 (select trim_scale(coalesce(iva_taxa, 0))::text taxa, sum(valor) total from p group by 1) x), '{}'::jsonb),
    'despesas', coalesce((select sum(base + iva) from d), 0),
    'despesas_pagas', coalesce((select sum(base + iva) from d where estado = 'paga'), 0),
    'despesas_por_pagar', coalesce((select sum(base + iva) from d where estado = 'por_pagar'), 0),
    'iva_dedutivel', coalesce((select sum(iva) from d), 0),
    'despesas_por_categoria', coalesce((select jsonb_object_agg(categoria, total) from
                 (select categoria, sum(base + iva) total from d group by categoria) x), '{}'::jsonb),
    'prestadores_bruto', coalesce((select sum(bruto) from pp), 0),
    'retencoes', coalesce((select sum(retencao) from pp), 0),
    'resultado_caixa', coalesce((select sum(valor) from p), 0)
                       - coalesce((select sum(base + iva) from d where estado = 'paga'), 0)
                       - coalesce((select sum(liquido) from pp), 0)
  ) into r;
  return r;
end $$;
revoke execute on function public.relatorio_financeiro(uuid, date, date) from public, anon;
