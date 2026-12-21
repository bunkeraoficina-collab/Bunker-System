-- Frente B da auditoria de 21/12/2026, parte 2: baixa em lote, totais do painel e da DRE no banco
-- e comissões com percentual congelado.
-- Itens do relatório: 06 (taxa de cartão como despesa nos relatórios), 07 (painel e DRE somavam
-- só as linhas que chegavam na tela), 09 (baixa em lote sem prévia), 12 (comissão passada mudava
-- com o cadastro) e 13 (o mesmo serviço podia virar duas contas a pagar).
-- Depende da migração 20261221000201 (colunas estorno_de e chave_recebimento).

-- ---------------------------------------------------------------------------
-- 09: baixa em lote com prévia, registro do conjunto e desfazer por lote
create table if not exists public.baixas_lote (
  id uuid primary key default gen_random_uuid(),
  ate date not null,
  fornecedor_id uuid references public.fornecedores (id) on delete set null,
  quantidade integer not null check (quantidade > 0),
  total numeric(12, 2) not null check (total > 0),
  pago_em date not null,
  criado_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  desfeito_em timestamptz,
  desfeito_por uuid references public.usuarios (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
alter table public.lancamentos add column if not exists baixa_lote_id uuid references public.baixas_lote (id) on delete set null;
create index if not exists lancamentos_baixa_lote_idx on public.lancamentos (baixa_lote_id) where baixa_lote_id is not null;

create trigger baixas_lote_atualizado_em before update on public.baixas_lote
  for each row execute function public.tocar_atualizado_em();
create trigger baixas_lote_historico after insert or update or delete on public.baixas_lote
  for each row execute function public.registrar_alteracao();
alter table public.baixas_lote enable row level security;
-- Só o dono vê; gravação só pelas funções abaixo.
create policy "dono ve baixas em lote" on public.baixas_lote for select to authenticated using (public.eh_dono());

-- Contas que a baixa alcançaria (mesmo filtro da baixa de verdade).
create or replace function public.previa_baixa_lote(p_ate date, p_fornecedor uuid default null)
returns table (quantidade integer, total numeric)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.eh_dono() then raise exception 'Só o dono dá baixa em lote.' using errcode = '42501'; end if;
  return query
  select count(*)::integer, coalesce(sum(l.valor), 0)::numeric(12, 2)
    from public.lancamentos l
   where l.tipo = 'saida' and l.pago_em is null and l.vencimento <= p_ate
     and (p_fornecedor is null or l.fornecedor_id = p_fornecedor);
end;
$$;
revoke execute on function public.previa_baixa_lote(date, uuid) from anon, public;
grant execute on function public.previa_baixa_lote(date, uuid) to authenticated;

-- Dá baixa só se o conjunto ainda é o mesmo da prévia (quantidade e soma conferidas).
create or replace function public.baixar_em_lote(p_ate date, p_fornecedor uuid, p_quantidade integer, p_total numeric)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_ids uuid[];
  v_qtd integer;
  v_total numeric(12, 2);
  v_lote uuid;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.eh_dono() then raise exception 'Só o dono dá baixa em lote.' using errcode = '42501'; end if;
  select array_agg(id), count(*), coalesce(sum(valor), 0)
    into v_ids, v_qtd, v_total
    from (select l.id, l.valor from public.lancamentos l
           where l.tipo = 'saida' and l.pago_em is null and l.vencimento <= p_ate
             and (p_fornecedor is null or l.fornecedor_id = p_fornecedor)
           for update) x;
  if v_qtd = 0 then raise exception 'Nenhuma conta a pagar em aberto nesse filtro.'; end if;
  if v_qtd <> p_quantidade or v_total <> round(p_total, 2) then
    raise exception 'A lista mudou desde a prévia: agora são % conta(s), R$ %. Confira de novo antes de dar baixa.',
      v_qtd, to_char(v_total, 'FM999G999G990D00');
  end if;
  insert into public.baixas_lote (ate, fornecedor_id, quantidade, total, pago_em)
  values (p_ate, p_fornecedor, v_qtd, v_total, v_hoje) returning id into v_lote;
  update public.lancamentos set pago_em = v_hoje, baixa_lote_id = v_lote where id = any (v_ids);
  return jsonb_build_object('lote', v_lote, 'quantidade', v_qtd, 'total', v_total);
end;
$$;
revoke execute on function public.baixar_em_lote(date, uuid, integer, numeric) from anon, public;
grant execute on function public.baixar_em_lote(date, uuid, integer, numeric) to authenticated;

-- Desfaz um lote: reabre as contas que ainda estão pagas por ele.
create or replace function public.desfazer_baixa_lote(p_lote uuid)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_lote public.baixas_lote;
  v_qtd integer;
begin
  if not public.eh_dono() then raise exception 'Só o dono desfaz baixa em lote.' using errcode = '42501'; end if;
  select * into v_lote from public.baixas_lote where id = p_lote for update;
  if not found then raise exception 'Lote não encontrado.'; end if;
  if v_lote.desfeito_em is not null then raise exception 'Esse lote já foi desfeito.'; end if;
  update public.lancamentos set pago_em = null, baixa_lote_id = null
   where baixa_lote_id = p_lote and pago_em = v_lote.pago_em;
  get diagnostics v_qtd = row_count;
  update public.baixas_lote set desfeito_em = now(), desfeito_por = auth.uid() where id = p_lote;
  return v_qtd;
end;
$$;
revoke execute on function public.desfazer_baixa_lote(uuid) from anon, public;
grant execute on function public.desfazer_baixa_lote(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 06 e 07: totais agrupados no banco (sem limite de linhas), com estornos e taxas de cartão.

-- Gráfico de 12 meses: estorno abate da entrada; taxa da máquina entra como saída.
create or replace view public.resumo_mensal with (security_invoker = true) as
select mes, tipo, sum(total) as total, sum(qtd)::bigint as quantidade
  from (
    select date_trunc('month', l.pago_em)::date as mes,
           case when l.estorno_de is not null then 'entrada' else l.tipo end as tipo,
           case when l.estorno_de is not null then -l.valor else l.valor end as total,
           case when l.estorno_de is null then 1 else 0 end::bigint as qtd
      from public.lancamentos l
     where l.pago_em is not null
    union all
    select date_trunc('month', l.pago_em)::date, 'saida', l.taxa_cartao, 0::bigint
      from public.lancamentos l
     where l.pago_em is not null and l.tipo = 'entrada' and l.taxa_cartao > 0
  ) x
 group by 1, 2;

-- Painel financeiro de um período (regime de caixa) e o que está em aberto.
create or replace function public.resumo_financeiro(p_de date, p_ate date)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v jsonb;
begin
  if not public.eh_dono() then raise exception 'Só o dono vê o financeiro.' using errcode = '42501'; end if;
  with pagos as (
    select l.*, coalesce(c.nome, 'Sem categoria') as categoria
      from public.lancamentos l left join public.categorias c on c.id = l.categoria_id
     where l.pago_em between p_de and p_ate
  ), estornados as (
    select estorno_de as id from public.lancamentos where estorno_de is not null
  ), os_validas as (
    select p.os_id, p.valor from pagos p
     where p.tipo = 'entrada' and p.os_id is not null and p.id not in (select id from estornados)
  ), entradas_cat as (
    -- Estorno abate da categoria da entrada (ele carrega a mesma categoria).
    select categoria as nome, sum(case when estorno_de is null then valor else -valor end) as valor
      from pagos where tipo = 'entrada' or estorno_de is not null group by 1
  ), saidas_cat as (
    select categoria as nome, sum(valor) as valor from pagos where tipo = 'saida' and estorno_de is null group by 1
    union all
    select 'Taxas de cartão (máquina)', sum(taxa_cartao) from pagos where tipo = 'entrada' and taxa_cartao > 0 having sum(taxa_cartao) > 0
  ), formas as (
    select coalesce(forma::text, 'nao_informado') as nome, sum(case when estorno_de is null then valor else -valor end) as valor
      from pagos where tipo = 'entrada' or estorno_de is not null group by 1
  ), abertos as (
    select l.tipo, l.valor, l.vencimento from public.lancamentos l where l.pago_em is null
  )
  select jsonb_build_object(
    'entradas', (select coalesce(sum(valor), 0) from pagos where tipo = 'entrada'),
    'estornos', (select coalesce(sum(valor), 0) from pagos where estorno_de is not null),
    'saidas', (select coalesce(sum(valor), 0) from pagos where tipo = 'saida' and estorno_de is null),
    'taxas_cartao', (select coalesce(sum(taxa_cartao), 0) from pagos where tipo = 'entrada'),
    'os_recebidas', (select count(distinct os_id) from os_validas),
    'total_os', (select coalesce(sum(valor), 0) from os_validas),
    'por_categoria_entrada', (select coalesce(jsonb_agg(jsonb_build_object('nome', nome, 'valor', valor) order by valor desc), '[]') from entradas_cat where valor <> 0),
    'por_categoria_saida', (select coalesce(jsonb_agg(jsonb_build_object('nome', nome, 'valor', valor) order by valor desc), '[]') from saidas_cat where valor <> 0),
    'por_forma', (select coalesce(jsonb_agg(jsonb_build_object('nome', nome, 'valor', valor) order by valor desc), '[]') from formas where valor <> 0),
    'a_receber', (select coalesce(sum(valor), 0) from abertos where tipo = 'entrada'),
    'a_pagar', (select coalesce(sum(valor), 0) from abertos where tipo = 'saida'),
    'atrasados_qtd', (select count(*) from abertos where vencimento < v_hoje),
    'atrasados_valor', (select coalesce(sum(valor), 0) from abertos where vencimento < v_hoje),
    'abertos_qtd', (select count(*) from abertos)
  ) into v;
  return v;
end;
$$;
revoke execute on function public.resumo_financeiro(date, date) from anon, public;
grant execute on function public.resumo_financeiro(date, date) to authenticated;

-- DRE do ano por mês (regime de caixa). grupo: receita, juros, cmv, despesa, retirada.
create or replace function public.dre_anual(p_ano integer)
returns table (grupo text, rotulo text, mes integer, valor numeric)
language plpgsql stable security invoker set search_path = ''
as $$
#variable_conflict use_column
declare
  v_de date := make_date(p_ano, 1, 1);
  v_ate date := make_date(p_ano, 12, 31);
begin
  if not public.eh_dono() then raise exception 'Só o dono vê a DRE.' using errcode = '42501'; end if;
  return query
  with l as (
    select x.*, coalesce(c.nome, 'Sem categoria') as categoria, extract(month from x.pago_em)::integer as m
      from public.lancamentos x left join public.categorias c on c.id = x.categoria_id
     where x.pago_em between v_de and v_ate
  ), linhas as (
    -- Receita: entrada sem os juros (juros têm linha própria).
    select 'receita'::text as g, categoria as r, m, valor - juros as v from l where tipo = 'entrada'
    union all
    select 'juros', 'Juros recebidos', m, juros from l where tipo = 'entrada' and juros > 0
    union all
    -- Estorno abate a receita (e os juros) do mês em que foi feito.
    select 'receita', l.categoria, l.m, -(o.valor - o.juros) from l join public.lancamentos o on o.id = l.estorno_de
    union all
    select 'juros', 'Juros recebidos', l.m, -o.juros from l join public.lancamentos o on o.id = l.estorno_de where o.juros > 0
    union all
    select 'despesa', 'Taxas de cartão (máquina)', m, taxa_cartao from l where tipo = 'entrada' and taxa_cartao > 0
    union all
    select case when categoria = 'Retirada dos sócios' then 'retirada' else 'despesa' end, categoria, m, valor
      from l where tipo = 'saida' and estorno_de is null and categoria <> 'Compra de peças'
    union all
    -- Custo das peças que saíram (OS e balcão; cancelamento de venda devolve o custo).
    select 'cmv', 'Custo das peças vendidas', extract(month from (mv.criado_em at time zone 'America/Sao_Paulo'))::integer,
           -mv.quantidade * coalesce(mv.custo_unitario, 0)
      from public.movimentos_estoque mv
     where mv.origem in ('os', 'balcao')
       and (mv.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate
  )
  select g, r, m, sum(v)::numeric(14, 2) from linhas group by g, r, m having sum(v) <> 0;
end;
$$;
revoke execute on function public.dre_anual(integer) from anon, public;
grant execute on function public.dre_anual(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 12 e 13: comissões apuradas e congeladas por serviço
create table if not exists public.comissoes (
  id uuid primary key default gen_random_uuid(),
  mecanico_id uuid references public.usuarios (id) on delete set null,
  mecanico_nome text not null,
  de date not null,
  ate date not null,
  percentual numeric(5, 2) not null,
  base numeric(12, 2) not null,
  valor numeric(12, 2) not null,
  -- Apagar a conta a pagar desfaz a apuração e libera os serviços para lançar de novo.
  lancamento_id uuid references public.lancamentos (id) on delete cascade,
  criado_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table if not exists public.comissoes_itens (
  id uuid primary key default gen_random_uuid(),
  comissao_id uuid not null references public.comissoes (id) on delete cascade,
  item_os_id uuid references public.itens_os (id) on delete set null,
  os_id uuid references public.ordens_servico (id) on delete set null,
  descricao text not null,
  base numeric(12, 2) not null,
  percentual numeric(5, 2) not null,
  valor numeric(12, 2) not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- Um serviço só entra numa apuração.
create unique index if not exists comissoes_itens_item_idx on public.comissoes_itens (item_os_id) where item_os_id is not null;
create index if not exists comissoes_itens_comissao_idx on public.comissoes_itens (comissao_id);

do $$
declare t text;
begin
  foreach t in array array['comissoes', 'comissoes_itens'] loop
    execute format('create trigger %1$s_atualizado_em before update on public.%1$I for each row execute function public.tocar_atualizado_em()', t);
    execute format('create trigger %1$s_historico after insert or update or delete on public.%1$I for each row execute function public.registrar_alteracao()', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;
create policy "dono ve comissoes" on public.comissoes for select to authenticated using (public.eh_dono());
create policy "dono ve itens de comissao" on public.comissoes_itens for select to authenticated using (public.eh_dono());

-- Serviços de OS entregues no período, por mecânico (do item ou, sem ele, da OS).
create or replace function public.servicos_comissionaveis(p_de date, p_ate date)
returns table (item_id uuid, os_id uuid, os_numero integer, mecanico_id uuid, descricao text, base numeric, tipo text)
language sql stable security definer set search_path = ''
as $$
  select i.id, o.id, o.numero, coalesce(i.mecanico_id, o.mecanico_id), i.descricao,
         round(i.quantidade * i.valor_unitario, 2), i.tipo
    from public.itens_os i
    join public.ordens_servico o on o.id = i.os_id
   where o.situacao = 'entregue'
     and i.situacao = 'aprovado'
     and o.finalizada_em >= (p_de::timestamp at time zone 'America/Sao_Paulo')
     and o.finalizada_em < ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
$$;
revoke execute on function public.servicos_comissionaveis(date, date) from anon, authenticated, public;

-- Tela de comissões: o que já foi lançado (congelado) e o que falta lançar (percentual de hoje).
create or replace function public.apurar_comissoes(p_de date, p_ate date)
returns table (mecanico_id uuid, nome text, percentual_atual numeric, os_qtd integer, pecas numeric,
               base_aberta numeric, valor_aberto numeric, base_lancada numeric, valor_lancado numeric)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.eh_dono() then raise exception 'Só o dono vê comissões.' using errcode = '42501'; end if;
  return query
  with s as (
    select sc.*, ci.id as ci_id, ci.base as ci_base, ci.valor as ci_valor, c.mecanico_nome
      from public.servicos_comissionaveis(p_de, p_ate) sc
      left join public.comissoes_itens ci on ci.item_os_id = sc.item_id
      left join public.comissoes c on c.id = ci.comissao_id
  ), g as (
    select s.mecanico_id as mid,
           max(s.mecanico_nome) as nome_congelado,
           count(distinct s.os_id)::integer as os_qtd,
           coalesce(sum(s.base) filter (where s.tipo = 'peca'), 0) as pecas,
           coalesce(sum(s.base) filter (where s.tipo = 'servico' and s.ci_id is null), 0) as base_aberta,
           coalesce(sum(s.ci_base) filter (where s.ci_id is not null), 0) as base_lancada,
           coalesce(sum(s.ci_valor) filter (where s.ci_id is not null), 0) as valor_lancado
      from s group by s.mecanico_id
  )
  select g.mid, coalesce(u.nome, g.nome_congelado, case when g.mid is null then 'Sem mecânico na OS' else 'Ex-funcionário' end),
         coalesce(u.comissao_percentual, 0), g.os_qtd, g.pecas,
         g.base_aberta, case when g.mid is null then 0 else round(g.base_aberta * coalesce(u.comissao_percentual, 0) / 100, 2) end,
         g.base_lancada, g.valor_lancado
    from g left join public.usuarios u on u.id = g.mid
   order by g.base_aberta + g.base_lancada desc;
end;
$$;
revoke execute on function public.apurar_comissoes(date, date) from anon, public;
grant execute on function public.apurar_comissoes(date, date) to authenticated;

-- Lança a comissão do período: congela percentual e base por serviço e cria a conta a pagar.
-- Serviço já apurado em outro lançamento (mesmo período ou sobreposto) não entra de novo.
create or replace function public.lancar_comissao(p_mecanico uuid, p_de date, p_ate date, p_vencimento date default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_u public.usuarios;
  v_base numeric(12, 2);
  v_valor numeric(12, 2);
  v_qtd integer;
  v_com uuid;
  v_lanc uuid;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.eh_dono() then raise exception 'Só o dono lança comissões.' using errcode = '42501'; end if;
  if p_de is null or p_ate is null or p_ate < p_de then raise exception 'Período inválido.'; end if;
  select * into v_u from public.usuarios where id = p_mecanico;
  if not found then raise exception 'Mecânico não encontrado.'; end if;
  -- Uma apuração por vez (duas abas lançando ao mesmo tempo esperam uma pela outra).
  perform pg_advisory_xact_lock(hashtext('bunker:lancar_comissao'));

  create temp table if not exists _novos (item_id uuid, os_id uuid, descricao text, base numeric) on commit drop;
  truncate _novos;
  insert into _novos
  select sc.item_id, sc.os_id, sc.descricao, sc.base
    from public.servicos_comissionaveis(p_de, p_ate) sc
   where sc.tipo = 'servico' and sc.mecanico_id = p_mecanico
     and not exists (select 1 from public.comissoes_itens ci where ci.item_os_id = sc.item_id);
  select count(*), coalesce(sum(base), 0) into v_qtd, v_base from _novos;
  if v_qtd = 0 then raise exception 'Nada novo para lançar: os serviços desse período já estão em outra comissão.'; end if;
  v_valor := round(v_base * v_u.comissao_percentual / 100, 2);
  if v_valor <= 0 then raise exception 'Comissão zerada (percentual de % em Usuários).', v_u.nome; end if;

  insert into public.lancamentos (tipo, descricao, valor, categoria_id, vencimento, origem, observacoes)
  values ('saida', 'Comissão ' || v_u.nome || ' (' || to_char(p_de, 'DD/MM/YYYY') || ' a ' || to_char(p_ate, 'DD/MM/YYYY') || ')',
          v_valor, (select id from public.categorias where tipo = 'saida' and nome = 'Comissões'),
          coalesce(p_vencimento, v_hoje), 'manual',
          v_qtd || ' serviço(s), base R$ ' || to_char(v_base, 'FM999G999G990D00') || ' × ' || v_u.comissao_percentual || '%')
  returning id into v_lanc;
  insert into public.comissoes (mecanico_id, mecanico_nome, de, ate, percentual, base, valor, lancamento_id)
  values (p_mecanico, v_u.nome, p_de, p_ate, v_u.comissao_percentual, v_base, v_valor, v_lanc)
  returning id into v_com;
  insert into public.comissoes_itens (comissao_id, item_os_id, os_id, descricao, base, percentual, valor)
  select v_com, item_id, os_id, descricao, base, v_u.comissao_percentual, round(base * v_u.comissao_percentual / 100, 2) from _novos;

  return jsonb_build_object('comissao', v_com, 'lancamento', v_lanc, 'servicos', v_qtd, 'base', v_base, 'valor', v_valor);
end;
$$;
revoke execute on function public.lancar_comissao(uuid, date, date, date) from anon, public;
grant execute on function public.lancar_comissao(uuid, date, date, date) to authenticated;
