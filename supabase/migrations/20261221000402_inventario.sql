-- Frente D (3/3): inventário com contagem física, segunda conferência e relatório de divergências.
--
-- * Abrir: dono ou atendente escolhe as peças (as de maior giro primeiro: saídas por OS e balcão
--   nos últimos 90 dias), todas, as abaixo do mínimo ou as de uma prateleira.
-- * Contar: contagem cega (quem conta não vê o saldo do sistema). O banco guarda o saldo do
--   sistema no momento da contagem; a diferença é contagem − esse saldo, então vendas feitas
--   entre a contagem e o ajuste não se perdem.
-- * Segunda conferência: toda peça que deu diferença precisa ser contada de novo por outra pessoa.
--   Vale a segunda contagem.
-- * Concluir: só o dono. Lança um ajuste por peça com diferença (movimento de estoque ligado ao
--   inventário, com quem ajustou e o motivo). Peça não contada fica de fora, sem ajuste.

alter table public.movimentos_estoque add column if not exists inventario_id uuid;

create table if not exists public.inventarios (
  id uuid primary key default gen_random_uuid(),
  numero integer generated always as identity unique,
  titulo text not null check (length(trim(titulo)) > 0),
  escopo text not null check (escopo in ('alto_giro', 'todas', 'abaixo_minimo', 'local')),
  situacao text not null default 'aberto' check (situacao in ('aberto', 'concluido', 'cancelado')),
  aberto_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  concluido_por uuid references public.usuarios (id) on delete set null,
  concluido_em timestamptz,
  motivo text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- Um inventário aberto por vez (a mesma peça não fica em dois ao mesmo tempo).
create unique index if not exists inventarios_um_aberto_idx on public.inventarios ((true)) where situacao = 'aberto';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'movimentos_estoque_inventario_fk') then
    alter table public.movimentos_estoque add constraint movimentos_estoque_inventario_fk
      foreign key (inventario_id) references public.inventarios (id) on delete set null;
  end if;
end $$;

create table if not exists public.inventario_itens (
  id uuid primary key default gen_random_uuid(),
  inventario_id uuid not null references public.inventarios (id) on delete cascade,
  produto_id uuid not null references public.produtos (id) on delete cascade,
  ordem integer not null,
  giro numeric(12, 3) not null default 0,
  custo numeric(12, 2) not null default 0,
  contagem1 numeric(12, 3) check (contagem1 >= 0),
  saldo1 numeric(12, 3),
  contado1_por uuid references public.usuarios (id) on delete set null,
  contado1_em timestamptz,
  contagem2 numeric(12, 3) check (contagem2 >= 0),
  saldo2 numeric(12, 3),
  contado2_por uuid references public.usuarios (id) on delete set null,
  contado2_em timestamptz,
  ajuste numeric(12, 3),
  movimento_id uuid references public.movimentos_estoque (id) on delete set null,
  ajustado_por uuid references public.usuarios (id) on delete set null,
  ajustado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (inventario_id, produto_id)
);
create index if not exists inventario_itens_ordem_idx on public.inventario_itens (inventario_id, ordem);

do $$
declare t text;
begin
  foreach t in array array['inventarios', 'inventario_itens'] loop
    execute format('drop trigger if exists %1$s_atualizado_em on public.%1$I', t);
    execute format('create trigger %1$s_atualizado_em before update on public.%1$I for each row execute function public.tocar_atualizado_em()', t);
    execute format('drop trigger if exists %1$s_historico on public.%1$I', t);
    execute format('create trigger %1$s_historico after insert or update or delete on public.%1$I for each row execute function public.registrar_alteracao()', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
-- Cabeçalho: quem conta vê. Itens (com saldo do sistema e contagens): só o dono; a equipe usa
-- itens_para_contar(), que não mostra saldo nem a contagem do outro.
drop policy if exists "balcao ve inventarios" on public.inventarios;
create policy "balcao ve inventarios" on public.inventarios for select to authenticated using (public.eh_balcao());
drop policy if exists "dono ve itens do inventario" on public.inventario_itens;
create policy "dono ve itens do inventario" on public.inventario_itens for select to authenticated using (public.eh_dono());

-- ---------------------------------------------------------------------------
-- Diferença final de um item: vale a segunda contagem; sem ela, a primeira.
create or replace function public.divergencia_item(i public.inventario_itens)
returns numeric language sql immutable set search_path = ''
as $$
  select case when i.contagem2 is not null then i.contagem2 - i.saldo2
              when i.contagem1 is not null then i.contagem1 - i.saldo1 end
$$;

create or replace function public.abrir_inventario(p_titulo text, p_escopo text, p_limite integer default 50, p_local text default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_n integer;
begin
  if not public.eh_balcao() then raise exception 'Só dono e atendente abrem inventário.' using errcode = '42501'; end if;
  if p_escopo not in ('alto_giro', 'todas', 'abaixo_minimo', 'local') then raise exception 'Escolha quais peças contar.'; end if;
  if p_escopo = 'local' and length(trim(coalesce(p_local, ''))) = 0 then raise exception 'Informe a prateleira ou gaveta.'; end if;
  if exists (select 1 from public.inventarios where situacao = 'aberto') then
    raise exception 'Já existe um inventário aberto. Conclua ou cancele antes de abrir outro.';
  end if;
  insert into public.inventarios (titulo, escopo) values (coalesce(nullif(trim(p_titulo), ''), 'Inventário'), p_escopo) returning id into v_id;

  insert into public.inventario_itens (inventario_id, produto_id, ordem, giro, custo)
  select v_id, x.id, row_number() over (order by x.giro desc, lower(x.descricao), x.id), x.giro, x.custo
    from (
      select p.id, p.descricao, p.custo, p.estoque_minimo, p.estoque_atual, p.localizacao,
             coalesce((select -sum(m.quantidade) from public.movimentos_estoque m
                        where m.produto_id = p.id and m.quantidade < 0 and m.origem in ('os', 'balcao')
                          and m.criado_em >= now() - interval '90 days'), 0) as giro
        from public.produtos p where p.ativo
    ) x
   where case p_escopo
           when 'alto_giro' then x.giro > 0
           when 'abaixo_minimo' then x.estoque_minimo > 0 and x.estoque_atual <= x.estoque_minimo
           when 'local' then lower(trim(coalesce(x.localizacao, ''))) = lower(trim(p_local))
           else true end
   order by x.giro desc, lower(x.descricao), x.id
   limit case when p_escopo = 'alto_giro' then greatest(least(coalesce(p_limite, 50), 2000), 1) end;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception '%', case p_escopo when 'alto_giro' then 'Nenhuma peça saiu nos últimos 90 dias. Escolha "todas as peças".'
                                   when 'local' then 'Nenhuma peça ativa nesse lugar.' else 'Nenhuma peça para contar.' end;
  end if;
  return v_id;
end;
$$;
revoke execute on function public.abrir_inventario(text, text, integer, text) from anon, public;
grant execute on function public.abrir_inventario(text, text, integer, text) to authenticated;

-- O que a pessoa logada tem para contar, sem saldo do sistema nem a contagem do outro.
--   etapa: 'contar' (1ª contagem), 'conferir' (2ª, por outra pessoa), 'aguardando' (deu diferença
--   e falta outra pessoa conferir), 'feito'.
create or replace function public.itens_para_contar(p_inventario uuid)
returns table (id uuid, ordem integer, produto_id uuid, descricao text, codigo text, marca text, localizacao text, etapa text, minha_contagem numeric)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.ordem, p.id, p.descricao, p.codigo, p.marca, p.localizacao,
         case when i.contagem1 is null then 'contar'
              when i.contagem1 <> i.saldo1 and i.contagem2 is null and i.contado1_por is distinct from auth.uid() then 'conferir'
              when i.contagem1 <> i.saldo1 and i.contagem2 is null then 'aguardando'
              else 'feito' end,
         case when i.contado2_por = auth.uid() then i.contagem2 when i.contado1_por = auth.uid() then i.contagem1 end
    from public.inventario_itens i join public.produtos p on p.id = i.produto_id
   where i.inventario_id = p_inventario and public.eh_balcao()
   order by i.ordem
$$;
revoke execute on function public.itens_para_contar(uuid) from anon, public;
grant execute on function public.itens_para_contar(uuid) to authenticated;

create or replace function public.contar_item(p_item uuid, p_quantidade numeric)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  i public.inventario_itens;
  v_situacao text;
  v_saldo numeric;
begin
  if not public.eh_balcao() then raise exception 'Só dono e atendente contam o estoque.' using errcode = '42501'; end if;
  if p_quantidade is null or p_quantidade < 0 then raise exception 'Informe a quantidade contada (zero ou mais).'; end if;
  select * into i from public.inventario_itens where id = p_item for update;
  if not found then raise exception 'Item do inventário não encontrado.'; end if;
  select situacao into v_situacao from public.inventarios where id = i.inventario_id;
  if v_situacao <> 'aberto' then raise exception 'Esse inventário já foi fechado.'; end if;
  -- Saldo do sistema neste momento (a peça fica travada até o fim da transação).
  select estoque_atual into v_saldo from public.produtos where id = i.produto_id for update;

  if i.contagem1 is null then
    update public.inventario_itens set contagem1 = p_quantidade, saldo1 = v_saldo, contado1_por = auth.uid(), contado1_em = now()
     where id = p_item;
    return case when p_quantidade = v_saldo then 'ok' else 'conferir' end;
  end if;
  if i.contagem1 = i.saldo1 then raise exception 'Essa peça já foi contada e bateu.'; end if;
  if i.contagem2 is not null then raise exception 'Essa peça já teve a segunda conferência.'; end if;
  if i.contado1_por = auth.uid() then raise exception 'A segunda conferência tem de ser feita por outra pessoa.'; end if;
  update public.inventario_itens set contagem2 = p_quantidade, saldo2 = v_saldo, contado2_por = auth.uid(), contado2_em = now()
   where id = p_item;
  return case when p_quantidade = v_saldo then 'ok' else 'diferenca' end;
end;
$$;
revoke execute on function public.contar_item(uuid, numeric) from anon, public;
grant execute on function public.contar_item(uuid, numeric) to authenticated;

-- Dono apaga as contagens de uma peça (contada errado) para contar de novo.
create or replace function public.recontar_item(p_item uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.eh_dono() then raise exception 'Só o dono manda recontar.' using errcode = '42501'; end if;
  update public.inventario_itens i
     set contagem1 = null, saldo1 = null, contado1_por = null, contado1_em = null,
         contagem2 = null, saldo2 = null, contado2_por = null, contado2_em = null
   where i.id = p_item and exists (select 1 from public.inventarios v where v.id = i.inventario_id and v.situacao = 'aberto');
  if not found then raise exception 'Esse inventário já foi fechado.'; end if;
end;
$$;
revoke execute on function public.recontar_item(uuid) from anon, public;
grant execute on function public.recontar_item(uuid) to authenticated;

create or replace function public.concluir_inventario(p_inventario uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v public.inventarios;
  i public.inventario_itens;
  v_div numeric;
  v_mov uuid;
  v_n integer := 0;
  v_valor numeric := 0;
  v_falta integer;
begin
  if not public.eh_dono() then raise exception 'Só o dono conclui o inventário e ajusta o estoque.' using errcode = '42501'; end if;
  select * into v from public.inventarios where id = p_inventario for update;
  if not found then raise exception 'Inventário não encontrado.'; end if;
  if v.situacao <> 'aberto' then raise exception 'Esse inventário já foi fechado.'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo do ajuste (ex.: inventário de dezembro).'; end if;
  select count(*) into v_falta from public.inventario_itens
   where inventario_id = p_inventario and contagem1 is not null and contagem1 <> saldo1 and contagem2 is null;
  if v_falta > 0 then
    raise exception '% peça(s) com diferença ainda sem a segunda conferência.', v_falta;
  end if;

  for i in select * from public.inventario_itens where inventario_id = p_inventario order by ordem for update loop
    v_div := public.divergencia_item(i);
    if v_div is null then continue; end if;
    v_mov := null;
    if v_div <> 0 then
      insert into public.movimentos_estoque (produto_id, quantidade, custo_unitario, origem, observacao, inventario_id)
      values (i.produto_id, v_div, i.custo, 'ajuste', 'Inventário #' || v.numero || ': ' || trim(p_motivo), p_inventario)
      returning id into v_mov;
      v_n := v_n + 1;
      v_valor := v_valor + v_div * i.custo;
    end if;
    update public.inventario_itens set ajuste = v_div, movimento_id = v_mov, ajustado_por = auth.uid(), ajustado_em = now()
     where id = i.id;
  end loop;
  update public.inventarios set situacao = 'concluido', concluido_por = auth.uid(), concluido_em = now(), motivo = trim(p_motivo)
   where id = p_inventario;
  return jsonb_build_object('ajustes', v_n, 'valor', round(v_valor, 2),
    'nao_contadas', (select count(*) from public.inventario_itens where inventario_id = p_inventario and contagem1 is null));
end;
$$;
revoke execute on function public.concluir_inventario(uuid, text) from anon, public;
grant execute on function public.concluir_inventario(uuid, text) to authenticated;

create or replace function public.cancelar_inventario(p_inventario uuid, p_motivo text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.eh_dono() then raise exception 'Só o dono cancela o inventário.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo do cancelamento.'; end if;
  update public.inventarios set situacao = 'cancelado', concluido_por = auth.uid(), concluido_em = now(), motivo = trim(p_motivo)
   where id = p_inventario and situacao = 'aberto';
  if not found then raise exception 'Esse inventário não está aberto.'; end if;
end;
$$;
revoke execute on function public.cancelar_inventario(uuid, text) from anon, public;
grant execute on function public.cancelar_inventario(uuid, text) to authenticated;
