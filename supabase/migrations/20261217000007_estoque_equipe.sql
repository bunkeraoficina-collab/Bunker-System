-- Fase 3: estoque com baixa automática, compras, kits de revisão, agenda e balcão (PDV).

-- ---------------------------------------------------------------------------
-- Estoque: todo movimento fica registrado e atualiza o saldo do produto.
create table public.movimentos_estoque (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references public.produtos (id) on delete cascade,
  quantidade numeric(12, 3) not null check (quantidade <> 0), -- positivo entra, negativo sai
  custo_unitario numeric(12, 2),
  origem text not null check (origem in ('os', 'compra', 'ajuste', 'balcao')),
  os_id uuid references public.ordens_servico (id) on delete set null,
  compra_id uuid,
  venda_id uuid,
  observacao text,
  criado_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now()
);
create index movimentos_estoque_produto_idx on public.movimentos_estoque (produto_id, criado_em desc);
create index movimentos_estoque_os_idx on public.movimentos_estoque (os_id);

create function public.aplicar_movimento_estoque()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.produtos set estoque_atual = estoque_atual + new.quantidade where id = new.produto_id;
    return new;
  else
    update public.produtos set estoque_atual = estoque_atual - old.quantidade where id = old.produto_id;
    return old;
  end if;
end;
$$;
create trigger movimentos_estoque_saldo after insert or delete on public.movimentos_estoque
  for each row execute function public.aplicar_movimento_estoque();

-- Baixa das peças quando a OS é entregue; devolve se ela sair de "entregue".
create function public.estoque_da_os()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.situacao = 'entregue' and old.situacao <> 'entregue' then
    insert into public.movimentos_estoque (produto_id, quantidade, custo_unitario, origem, os_id, observacao)
    select i.produto_id, -i.quantidade, p.custo, 'os', new.id, 'OS #' || new.numero
      from public.itens_os i join public.produtos p on p.id = i.produto_id
     where i.os_id = new.id and i.tipo = 'peca' and i.situacao = 'aprovado';
  elsif old.situacao = 'entregue' and new.situacao <> 'entregue' then
    delete from public.movimentos_estoque where os_id = new.id and origem = 'os';
  end if;
  return new;
end;
$$;
create trigger ordens_servico_estoque after update of situacao on public.ordens_servico
  for each row execute function public.estoque_da_os();

-- ---------------------------------------------------------------------------
-- Compras de fornecedores.
create table public.compras (
  id uuid primary key default gen_random_uuid(),
  numero integer generated always as identity unique,
  fornecedor_id uuid references public.fornecedores (id) on delete set null,
  numero_nota text,
  data date not null default (now() at time zone 'America/Sao_Paulo')::date,
  situacao text not null default 'aberta' check (situacao in ('aberta', 'recebida', 'cancelada')),
  frete numeric(12, 2) not null default 0 check (frete >= 0),
  total numeric(12, 2) not null default 0,
  recebida_em timestamptz,
  observacoes text,
  criado_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.itens_compra (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references public.compras (id) on delete cascade,
  produto_id uuid not null references public.produtos (id) on delete restrict,
  quantidade numeric(12, 3) not null check (quantidade > 0),
  custo_unitario numeric(12, 2) not null check (custo_unitario >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index itens_compra_compra_idx on public.itens_compra (compra_id);

alter table public.movimentos_estoque
  add constraint movimentos_estoque_compra_fkey foreign key (compra_id) references public.compras (id) on delete cascade;

create function public.recalcular_total_compra()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_id uuid := coalesce(new.compra_id, old.compra_id);
begin
  update public.compras c
     set total = c.frete + coalesce((select sum(quantidade * custo_unitario) from public.itens_compra where compra_id = v_id), 0)
   where c.id = v_id;
  return null;
end;
$$;
create trigger itens_compra_total after insert or update or delete on public.itens_compra
  for each row execute function public.recalcular_total_compra();

-- Frete mudou: total = frete + itens.
create function public.compras_total_com_frete()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  new.total := new.frete + coalesce((select sum(quantidade * custo_unitario) from public.itens_compra where compra_id = new.id), 0);
  return new;
end;
$$;
create trigger compras_frete before update of frete on public.compras
  for each row execute function public.compras_total_com_frete();

-- Recebe a compra: entra no estoque, atualiza o custo das peças e cria a conta a pagar.
create function public.receber_compra(p_compra uuid, p_vencimento date, p_parcelas integer, p_pago boolean, p_forma public.forma_pagamento)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  c public.compras;
  v_cat uuid;
  v_parc integer := greatest(coalesce(p_parcelas, 1), 1);
  v_base numeric;
  i integer;
begin
  if not public.eh_balcao() then raise exception 'Só dono e atendente recebem compras.'; end if;
  select * into c from public.compras where id = p_compra for update;
  if not found then raise exception 'Compra não encontrada.'; end if;
  if c.situacao <> 'aberta' then raise exception 'Essa compra já foi recebida ou cancelada.'; end if;
  if not exists (select 1 from public.itens_compra where compra_id = c.id) then raise exception 'A compra não tem itens.'; end if;

  insert into public.movimentos_estoque (produto_id, quantidade, custo_unitario, origem, compra_id, observacao)
  select produto_id, quantidade, custo_unitario, 'compra', c.id, 'Compra #' || c.numero
    from public.itens_compra where compra_id = c.id;

  update public.produtos p set custo = ic.custo_unitario
    from (select distinct on (produto_id) produto_id, custo_unitario from public.itens_compra where compra_id = c.id order by produto_id, criado_em desc) ic
   where p.id = ic.produto_id;

  update public.compras set situacao = 'recebida', recebida_em = now() where id = c.id;

  if c.total > 0 then
    select id into v_cat from public.categorias where tipo = 'saida' and nome = 'Compra de peças';
    v_base := floor(c.total * 100 / v_parc) / 100;
    for i in 1..v_parc loop
      insert into public.lancamentos (tipo, descricao, valor, categoria_id, forma, vencimento, pago_em, fornecedor_id, parcela, parcelas, origem, observacoes)
      values ('saida',
              'Compra #' || c.numero || coalesce(' (NF ' || c.numero_nota || ')', '') || case when v_parc > 1 then ' (' || i || '/' || v_parc || ')' else '' end,
              case when i = 1 then c.total - v_base * (v_parc - 1) else v_base end,
              v_cat, p_forma,
              (coalesce(p_vencimento, (now() at time zone 'America/Sao_Paulo')::date) + make_interval(months => i - 1))::date,
              case when p_pago and i = 1 then (now() at time zone 'America/Sao_Paulo')::date end,
              c.fornecedor_id,
              case when v_parc > 1 then i end, case when v_parc > 1 then v_parc end,
              'compra', null);
    end loop;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Kits de revisão: lista pronta de peças e serviços por modelo.
create table public.kits (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  modelos text, -- ex.: "CB 300, XRE 300"
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.itens_kit (
  id uuid primary key default gen_random_uuid(),
  kit_id uuid not null references public.kits (id) on delete cascade,
  tipo text not null check (tipo in ('peca', 'servico')),
  produto_id uuid references public.produtos (id) on delete cascade,
  servico_id uuid references public.servicos (id) on delete cascade,
  quantidade numeric(12, 3) not null default 1 check (quantidade > 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check ((tipo = 'peca' and produto_id is not null) or (tipo = 'servico' and servico_id is not null))
);
create index itens_kit_kit_idx on public.itens_kit (kit_id);

-- ---------------------------------------------------------------------------
-- Agenda.
create table public.agendamentos (
  id uuid primary key default gen_random_uuid(),
  inicio timestamptz not null,
  duracao_min integer not null default 60 check (duracao_min > 0),
  cliente_id uuid references public.clientes (id) on delete set null,
  moto_id uuid references public.motos (id) on delete set null,
  nome text not null check (length(trim(nome)) > 0),
  telefone text,
  moto_texto text,
  servico text,
  mecanico_id uuid references public.usuarios (id) on delete set null,
  situacao text not null default 'marcado' check (situacao in ('marcado', 'confirmado', 'chegou', 'faltou', 'cancelado')),
  os_id uuid references public.ordens_servico (id) on delete set null,
  observacoes text,
  criado_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index agendamentos_inicio_idx on public.agendamentos (inicio);

-- ---------------------------------------------------------------------------
-- Balcão (PDV): venda de peças sem OS.
create table public.vendas (
  id uuid primary key default gen_random_uuid(),
  numero integer generated always as identity unique,
  cliente_id uuid references public.clientes (id) on delete set null,
  desconto numeric(12, 2) not null default 0 check (desconto >= 0),
  total numeric(12, 2) not null default 0,
  situacao text not null default 'concluida' check (situacao in ('concluida', 'cancelada')),
  criado_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.itens_venda (
  id uuid primary key default gen_random_uuid(),
  venda_id uuid not null references public.vendas (id) on delete cascade,
  produto_id uuid references public.produtos (id) on delete set null,
  descricao text not null,
  quantidade numeric(12, 3) not null check (quantidade > 0),
  valor_unitario numeric(12, 2) not null check (valor_unitario >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index itens_venda_venda_idx on public.itens_venda (venda_id);

alter table public.movimentos_estoque
  add constraint movimentos_estoque_venda_fkey foreign key (venda_id) references public.vendas (id) on delete cascade;
alter table public.lancamentos add column venda_id uuid references public.vendas (id) on delete cascade;

-- Fecha uma venda de balcão de uma vez: itens, baixa no estoque e recebimento (no caixa aberto).
-- p_itens: [{"produto_id": uuid, "quantidade": n, "valor_unitario": n}]
-- p_pagamentos: [{"forma": "pix", "valor": n, "conta_id": uuid|null}]
create function public.finalizar_venda(p_itens jsonb, p_pagamentos jsonb, p_cliente uuid, p_desconto numeric)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_venda public.vendas;
  v_bruto numeric;
  v_total numeric;
  v_pago numeric;
  v_caixa uuid;
  v_cat uuid;
  p jsonb;
begin
  if not public.eh_balcao() then raise exception 'Só dono e atendente vendem no balcão.'; end if;
  if jsonb_array_length(coalesce(p_itens, '[]')) = 0 then raise exception 'Adicione pelo menos uma peça.'; end if;

  insert into public.vendas (cliente_id, desconto) values (p_cliente, coalesce(p_desconto, 0)) returning * into v_venda;

  insert into public.itens_venda (venda_id, produto_id, descricao, quantidade, valor_unitario)
  select v_venda.id, pr.id, pr.descricao, (x->>'quantidade')::numeric, (x->>'valor_unitario')::numeric
    from jsonb_array_elements(p_itens) x
    join public.produtos pr on pr.id = (x->>'produto_id')::uuid;

  select sum(quantidade * valor_unitario) into v_bruto from public.itens_venda where venda_id = v_venda.id;
  v_total := greatest(coalesce(v_bruto, 0) - coalesce(p_desconto, 0), 0);
  update public.vendas set total = v_total where id = v_venda.id;

  select coalesce(sum((x->>'valor')::numeric), 0) into v_pago from jsonb_array_elements(coalesce(p_pagamentos, '[]')) x;
  if round(v_pago, 2) <> round(v_total, 2) then
    raise exception 'Os pagamentos (R$ %) não fecham com o total (R$ %).', to_char(v_pago, 'FM999G990D00'), to_char(v_total, 'FM999G990D00');
  end if;

  insert into public.movimentos_estoque (produto_id, quantidade, custo_unitario, origem, venda_id, observacao)
  select i.produto_id, -i.quantidade, pr.custo, 'balcao', v_venda.id, 'Venda #' || v_venda.numero
    from public.itens_venda i join public.produtos pr on pr.id = i.produto_id
   where i.venda_id = v_venda.id;

  select id into v_caixa from public.caixas where fechado_em is null limit 1;
  select id into v_cat from public.categorias where tipo = 'entrada' and nome = 'Venda de peças no balcão';
  for p in select * from jsonb_array_elements(coalesce(p_pagamentos, '[]')) loop
    if (p->>'valor')::numeric <= 0 then continue; end if;
    if p->>'forma' = 'dinheiro' and v_caixa is null then raise exception 'Para receber em dinheiro, abra o caixa do dia primeiro.'; end if;
    insert into public.lancamentos (tipo, descricao, valor, categoria_id, conta_id, forma, vencimento, pago_em, cliente_id, caixa_id, venda_id, origem)
    values ('entrada', 'Venda balcão #' || v_venda.numero, (p->>'valor')::numeric, v_cat, nullif(p->>'conta_id', '')::uuid,
            (p->>'forma')::public.forma_pagamento, (now() at time zone 'America/Sao_Paulo')::date, (now() at time zone 'America/Sao_Paulo')::date,
            p_cliente, v_caixa, v_venda.id, 'balcao');
  end loop;

  return v_venda.numero;
end;
$$;

-- Cancela a venda: devolve ao estoque e apaga os recebimentos (só o dono).
create function public.cancelar_venda(p_venda uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.eh_dono() then raise exception 'Só o dono cancela vendas.'; end if;
  delete from public.movimentos_estoque where venda_id = p_venda;
  delete from public.lancamentos where venda_id = p_venda;
  update public.vendas set situacao = 'cancelada' where id = p_venda and situacao = 'concluida';
end;
$$;

-- ---------------------------------------------------------------------------
-- Gatilhos padrão, RLS e permissões.
do $$
declare t text;
begin
  foreach t in array array['compras', 'itens_compra', 'kits', 'itens_kit', 'agendamentos', 'vendas', 'itens_venda'] loop
    execute format('create trigger %1$s_atualizado_em before update on public.%1$I for each row execute function public.tocar_atualizado_em()', t);
    execute format('create trigger %1$s_historico after insert or update or delete on public.%1$I for each row execute function public.registrar_alteracao()', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;
create trigger movimentos_estoque_historico after insert or update or delete on public.movimentos_estoque
  for each row execute function public.registrar_alteracao();
alter table public.movimentos_estoque enable row level security;

-- Estoque: equipe vê; dono e atendente fazem ajuste manual. OS, compras e balcão entram pelas funções.
create policy "equipe ve movimentos" on public.movimentos_estoque for select to authenticated using (public.eh_usuario_ativo());
create policy "balcao ajusta estoque" on public.movimentos_estoque for insert to authenticated
  with check (public.eh_balcao() and origem = 'ajuste');

-- Compras: dono e atendente.
create policy "balcao ve compras" on public.compras for select to authenticated using (public.eh_balcao());
create policy "balcao cria compras" on public.compras for insert to authenticated with check (public.eh_balcao());
create policy "balcao altera compras" on public.compras for update to authenticated using (public.eh_balcao()) with check (public.eh_balcao());
create policy "dono apaga compras" on public.compras for delete to authenticated using (public.eh_dono());
create policy "balcao itens compra" on public.itens_compra for all to authenticated
  using (public.eh_balcao() and exists (select 1 from public.compras c where c.id = compra_id and c.situacao = 'aberta'))
  with check (public.eh_balcao() and exists (select 1 from public.compras c where c.id = compra_id and c.situacao = 'aberta'));
create policy "balcao ve itens compra" on public.itens_compra for select to authenticated using (public.eh_balcao());

-- Kits: equipe vê e usa; dono e atendente montam.
create policy "equipe ve kits" on public.kits for select to authenticated using (public.eh_usuario_ativo());
create policy "balcao gerencia kits" on public.kits for all to authenticated using (public.eh_balcao()) with check (public.eh_balcao());
create policy "equipe ve itens kit" on public.itens_kit for select to authenticated using (public.eh_usuario_ativo());
create policy "balcao gerencia itens kit" on public.itens_kit for all to authenticated using (public.eh_balcao()) with check (public.eh_balcao());

-- Agenda: toda a equipe.
create policy "equipe ve agenda" on public.agendamentos for select to authenticated using (public.eh_usuario_ativo());
create policy "equipe cria agenda" on public.agendamentos for insert to authenticated with check (public.eh_usuario_ativo());
create policy "equipe altera agenda" on public.agendamentos for update to authenticated using (public.eh_usuario_ativo()) with check (public.eh_usuario_ativo());
create policy "equipe apaga agenda" on public.agendamentos for delete to authenticated using (public.eh_usuario_ativo());

-- Vendas: dono e atendente veem; criação só pela função finalizar_venda.
create policy "balcao ve vendas" on public.vendas for select to authenticated using (public.eh_balcao());
create policy "balcao ve itens venda" on public.itens_venda for select to authenticated using (public.eh_balcao());

-- Atendente também vê os recebimentos do balcão.
create policy "atendente ve vendas no financeiro" on public.lancamentos for select to authenticated
  using (public.eh_balcao() and venda_id is not null);

revoke execute on function public.aplicar_movimento_estoque() from anon, authenticated, public;
revoke execute on function public.estoque_da_os() from anon, authenticated, public;
revoke execute on function public.recalcular_total_compra() from anon, authenticated, public;
revoke execute on function public.compras_total_com_frete() from anon, authenticated, public;
revoke execute on function public.receber_compra(uuid, date, integer, boolean, public.forma_pagamento) from anon, public;
revoke execute on function public.finalizar_venda(jsonb, jsonb, uuid, numeric) from anon, public;
revoke execute on function public.cancelar_venda(uuid) from anon, public;
grant execute on function public.receber_compra(uuid, date, integer, boolean, public.forma_pagamento) to authenticated;
grant execute on function public.finalizar_venda(jsonb, jsonb, uuid, numeric) to authenticated;
grant execute on function public.cancelar_venda(uuid) to authenticated;
