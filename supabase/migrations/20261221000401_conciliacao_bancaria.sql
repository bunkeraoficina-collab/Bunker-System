-- Frente D (2/3): conciliação bancária e de Pix.
--
-- O dono importa o extrato do banco (OFX ou CSV, lido no navegador) e o sistema casa cada linha
-- com o que já está lançado:
--   * saída ou entrada da mesma conta, mesmo valor, data até 3 dias de diferença (Pix, boleto,
--     transferência; cartão fica de fora porque chega pelos recebíveis);
--   * repasse da maquininha: um recebível, ou a soma dos recebíveis previstos de um dia
--     (da máquina ou de todas), dá baixa neles (situação "recebido").
-- O que sobra são as divergências: linha do banco sem lançamento e lançamento sem linha no banco.
-- O dono resolve à mão (casar, criar lançamento, ignorar com motivo) antes de fechar o mês.
-- Linhas repetidas (mesmo arquivo importado de novo) não entram duas vezes.

-- ---------------------------------------------------------------------------
create table if not exists public.extratos (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references public.contas (id) on delete restrict,
  arquivo text not null check (length(trim(arquivo)) > 0),
  formato text not null check (formato in ('ofx', 'csv')),
  inicio date,
  fim date,
  saldo_final numeric(12, 2),
  linhas integer not null default 0,
  novas integer not null default 0,
  importado_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.extrato_linhas (
  id uuid primary key default gen_random_uuid(),
  extrato_id uuid not null references public.extratos (id) on delete cascade,
  conta_id uuid not null references public.contas (id) on delete restrict,
  data date not null,
  valor numeric(12, 2) not null check (valor <> 0),
  descricao text not null default '',
  documento text,
  chave text not null check (length(chave) between 1 and 300),
  situacao text not null default 'pendente' check (situacao in ('pendente', 'conciliada', 'ignorada')),
  como text check (como in ('automatico', 'manual', 'criado', 'recebiveis')),
  lancamento_id uuid references public.lancamentos (id) on delete set null,
  conciliado_por uuid references public.usuarios (id) on delete set null,
  conciliado_em timestamptz,
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (conta_id, chave)
);
create index if not exists extrato_linhas_conta_data_idx on public.extrato_linhas (conta_id, data);
create index if not exists extrato_linhas_pendentes_idx on public.extrato_linhas (conta_id, data) where situacao = 'pendente';
-- Um lançamento casa com uma linha só.
create unique index if not exists extrato_linhas_lancamento_idx on public.extrato_linhas (lancamento_id) where lancamento_id is not null;

alter table public.recebiveis_cartao
  add column if not exists extrato_linha_id uuid references public.extrato_linhas (id) on delete set null;
create index if not exists recebiveis_cartao_linha_idx on public.recebiveis_cartao (extrato_linha_id) where extrato_linha_id is not null;

do $$
declare t text;
begin
  foreach t in array array['extratos', 'extrato_linhas'] loop
    execute format('drop trigger if exists %1$s_atualizado_em on public.%1$I', t);
    execute format('create trigger %1$s_atualizado_em before update on public.%1$I for each row execute function public.tocar_atualizado_em()', t);
    execute format('drop trigger if exists %1$s_historico on public.%1$I', t);
    execute format('create trigger %1$s_historico after insert or update or delete on public.%1$I for each row execute function public.registrar_alteracao()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "dono ve %1$s" on public.%1$I', t);
    execute format('create policy "dono ve %1$s" on public.%1$I for select to authenticated using (public.eh_dono())', t);
  end loop;
end $$;
-- Sem política de escrita: só as funções abaixo gravam.

-- Lançamento apagado (ou recebíveis devolvidos): a linha volta a ficar pendente.
create or replace function public.extrato_linha_coerente()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.situacao = 'conciliada' and new.lancamento_id is null and new.como is distinct from 'recebiveis' then
    new.situacao := 'pendente';
    new.como := null;
    new.conciliado_por := null;
    new.conciliado_em := null;
    new.observacao := coalesce(new.observacao || ' · ', '') || 'Lançamento apagado; conferir de novo';
  end if;
  return new;
end;
$$;
drop trigger if exists extrato_linhas_coerente on public.extrato_linhas;
create trigger extrato_linhas_coerente before update on public.extrato_linhas
  for each row execute function public.extrato_linha_coerente();

-- ---------------------------------------------------------------------------
-- Casamento automático. Só mexe em linhas pendentes da conta; devolve quantas casou.
create or replace function public.conciliar_automatico(p_conta uuid)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  ln record;
  v_lanc uuid;
  v_ids uuid[];
  v_dia date;
  v_n integer := 0;
begin
  if not public.eh_dono() then raise exception 'Só o dono faz a conciliação.' using errcode = '42501'; end if;

  for ln in select * from public.extrato_linhas
             where conta_id = p_conta and situacao = 'pendente' order by data, valor, id
  loop
    -- 1) Lançamento da conta com o mesmo valor e sinal, data mais próxima (até 3 dias).
    select l.id into v_lanc
      from public.lancamentos l
     where l.conta_id = p_conta
       and l.pago_em between ln.data - 3 and ln.data + 3
       and l.tipo = case when ln.valor > 0 then 'entrada' else 'saida' end
       and l.valor - case when l.tipo = 'entrada' then coalesce(l.taxa_cartao, 0) else 0 end = abs(ln.valor)
       and coalesce(l.forma::text, '') not in ('debito', 'credito', 'dinheiro')
       and not exists (select 1 from public.extrato_linhas x where x.lancamento_id = l.id)
     order by abs(l.pago_em - ln.data), l.criado_em, l.id
     limit 1
     for update of l skip locked;
    if v_lanc is not null then
      update public.extrato_linhas set situacao = 'conciliada', como = 'automatico', lancamento_id = v_lanc,
             conciliado_por = auth.uid(), conciliado_em = now() where id = ln.id;
      v_n := v_n + 1;
      continue;
    end if;
    if ln.valor < 0 then continue; end if;

    -- 2) Repasse da maquininha: recebíveis previstos que caem nesta conta (ou sem conta de banco
    --    definida na máquina), do dia da linha até 5 dias antes.
    v_ids := null;
    -- 2a) um recebível com o valor exato.
    select array[r.id] into v_ids
      from public.recebiveis_cartao r left join public.contas c on c.id = r.conta_id
     where r.situacao = 'previsto' and r.extrato_linha_id is null
       and (r.conta_id = p_conta or r.conta_id is null or c.tipo = 'maquininha')
       and r.previsto_para between ln.data - 5 and ln.data + 1
       and r.valor_liquido = ln.valor
     order by abs(r.previsto_para - ln.data), r.venda_em, r.id
     limit 1;
    -- 2b) soma de um dia (por máquina, depois todas as máquinas).
    if v_ids is null then
      for v_dia in select generate_series(ln.data, ln.data - 5, interval '-1 day')::date loop
        select array_agg(r.id) into v_ids
          from public.recebiveis_cartao r left join public.contas c on c.id = r.conta_id
         where r.situacao = 'previsto' and r.extrato_linha_id is null and r.previsto_para = v_dia
           and (r.conta_id = p_conta or r.conta_id is null or c.tipo = 'maquininha')
         group by r.maquina_id
        having sum(r.valor_liquido) = ln.valor
         limit 1;
        exit when v_ids is not null;
        select array_agg(r.id) into v_ids
          from public.recebiveis_cartao r left join public.contas c on c.id = r.conta_id
         where r.situacao = 'previsto' and r.extrato_linha_id is null and r.previsto_para = v_dia
           and (r.conta_id = p_conta or r.conta_id is null or c.tipo = 'maquininha')
        having sum(r.valor_liquido) = ln.valor;
        exit when v_ids is not null;
      end loop;
    end if;
    if v_ids is not null then
      update public.recebiveis_cartao set situacao = 'liquidado', liquidado_em = ln.data, liquidado_por = auth.uid(),
             extrato_linha_id = ln.id where id = any (v_ids);
      update public.extrato_linhas set situacao = 'conciliada', como = 'recebiveis',
             conciliado_por = auth.uid(), conciliado_em = now(),
             observacao = 'Repasse do cartão (' || cardinality(v_ids) || ' recebível(is))' where id = ln.id;
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;
revoke execute on function public.conciliar_automatico(uuid) from anon, public;
grant execute on function public.conciliar_automatico(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Importa as linhas (já lidas do arquivo no navegador) e roda o casamento automático.
-- p_linhas: [{data, valor, descricao, documento, chave}]
create or replace function public.importar_extrato(p_conta uuid, p_arquivo text, p_formato text,
                                                    p_inicio date, p_fim date, p_saldo_final numeric, p_linhas jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_total integer;
  v_novas integer;
  v_auto integer;
begin
  if not public.eh_dono() then raise exception 'Só o dono importa extratos.' using errcode = '42501'; end if;
  if not exists (select 1 from public.contas where id = p_conta) then raise exception 'Escolha a conta do extrato.'; end if;
  if jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then raise exception 'O extrato não tem lançamentos.'; end if;
  if jsonb_array_length(p_linhas) > 10000 then raise exception 'Extrato grande demais (máximo 10.000 linhas). Divida o período.'; end if;
  v_total := jsonb_array_length(p_linhas);

  insert into public.extratos (conta_id, arquivo, formato, inicio, fim, saldo_final, linhas)
  values (p_conta, left(trim(p_arquivo), 200), p_formato, p_inicio, p_fim, round(p_saldo_final, 2), v_total)
  returning id into v_id;

  insert into public.extrato_linhas (extrato_id, conta_id, data, valor, descricao, documento, chave)
  select v_id, p_conta, (x->>'data')::date, round((x->>'valor')::numeric, 2),
         left(coalesce(x->>'descricao', ''), 300), left(nullif(x->>'documento', ''), 60), left(x->>'chave', 300)
    from jsonb_array_elements(p_linhas) x
   where (x->>'valor')::numeric <> 0
  on conflict (conta_id, chave) do nothing;
  get diagnostics v_novas = row_count;
  update public.extratos set novas = v_novas where id = v_id;

  v_auto := public.conciliar_automatico(p_conta);
  return jsonb_build_object('id', v_id, 'linhas', v_total, 'novas', v_novas, 'repetidas', v_total - v_novas, 'casadas', v_auto);
end;
$$;
revoke execute on function public.importar_extrato(uuid, text, text, date, date, numeric, jsonb) from anon, public;
grant execute on function public.importar_extrato(uuid, text, text, date, date, numeric, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Ações manuais do dono.
create or replace function public.linha_pendente(p_linha uuid)
returns public.extrato_linhas language plpgsql security definer set search_path = ''
as $$
declare
  v public.extrato_linhas;
begin
  if not public.eh_dono() then raise exception 'Só o dono faz a conciliação.' using errcode = '42501'; end if;
  select * into v from public.extrato_linhas where id = p_linha for update;
  if not found then raise exception 'Linha do extrato não encontrada.'; end if;
  if v.situacao <> 'pendente' then raise exception 'Essa linha já foi resolvida. Desfaça antes de mudar.'; end if;
  return v;
end;
$$;
revoke all on function public.linha_pendente(uuid) from public, anon, authenticated;

-- Casar com um lançamento escolhido (mesmo valor e mesmo sentido).
create or replace function public.conciliar_linha(p_linha uuid, p_lancamento uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v public.extrato_linhas := public.linha_pendente(p_linha);
  l public.lancamentos;
begin
  select * into l from public.lancamentos where id = p_lancamento for update;
  if not found then raise exception 'Lançamento não encontrado.'; end if;
  if l.tipo <> (case when v.valor > 0 then 'entrada' else 'saida' end) then
    raise exception 'A linha é uma % e o lançamento é uma %.', case when v.valor > 0 then 'entrada' else 'saída' end,
      case when l.tipo = 'entrada' then 'entrada' else 'saída' end;
  end if;
  if l.valor - (case when l.tipo = 'entrada' then coalesce(l.taxa_cartao, 0) else 0 end) <> abs(v.valor) then
    raise exception 'Valores diferentes: banco R$ %, lançamento R$ %. Corrija o lançamento ou crie um para a diferença.',
      to_char(abs(v.valor), 'FM999G999G990D00'), to_char(l.valor, 'FM999G999G990D00');
  end if;
  if exists (select 1 from public.extrato_linhas where lancamento_id = p_lancamento) then
    raise exception 'Esse lançamento já está casado com outra linha do extrato.';
  end if;
  update public.extrato_linhas set situacao = 'conciliada', como = 'manual', lancamento_id = p_lancamento,
         conciliado_por = auth.uid(), conciliado_em = now() where id = p_linha;
  -- Lançamento ainda em aberto: o banco mostra que foi pago nesse dia.
  if l.pago_em is null then
    update public.lancamentos set pago_em = v.data where id = p_lancamento;
  end if;
end;
$$;
revoke execute on function public.conciliar_linha(uuid, uuid) from anon, public;
grant execute on function public.conciliar_linha(uuid, uuid) to authenticated;

-- Casar um repasse com recebíveis escolhidos (a soma dos líquidos precisa bater).
create or replace function public.conciliar_linha_recebiveis(p_linha uuid, p_recebiveis uuid[])
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v public.extrato_linhas := public.linha_pendente(p_linha);
  v_soma numeric;
  v_n integer;
begin
  if v.valor <= 0 then raise exception 'Repasse de cartão é uma entrada.'; end if;
  select sum(valor_liquido), count(*) into v_soma, v_n from public.recebiveis_cartao
   where id = any (p_recebiveis) and situacao = 'previsto' and extrato_linha_id is null;
  if v_n is distinct from cardinality(p_recebiveis) or v_n = 0 then raise exception 'Algum recebível já foi baixado. Recarregue a página.'; end if;
  if v_soma <> v.valor then
    raise exception 'A soma dos recebíveis (R$ %) não bate com o banco (R$ %).', to_char(v_soma, 'FM999G999G990D00'), to_char(v.valor, 'FM999G999G990D00');
  end if;
  update public.recebiveis_cartao set situacao = 'liquidado', liquidado_em = v.data, liquidado_por = auth.uid(), extrato_linha_id = p_linha
   where id = any (p_recebiveis);
  update public.extrato_linhas set situacao = 'conciliada', como = 'recebiveis', conciliado_por = auth.uid(), conciliado_em = now(),
         observacao = 'Repasse do cartão (' || v_n || ' recebível(is))' where id = p_linha;
end;
$$;
revoke execute on function public.conciliar_linha_recebiveis(uuid, uuid[]) from anon, public;
grant execute on function public.conciliar_linha_recebiveis(uuid, uuid[]) to authenticated;

-- Linha do banco que não estava no sistema (tarifa, Pix sem OS...): cria o lançamento pago e casa.
create or replace function public.criar_lancamento_da_linha(p_linha uuid, p_descricao text, p_categoria uuid default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v public.extrato_linhas := public.linha_pendente(p_linha);
  v_id uuid;
begin
  if p_categoria is not null and not exists (
    select 1 from public.categorias where id = p_categoria and tipo = (case when v.valor > 0 then 'entrada' else 'saida' end)
  ) then
    raise exception 'A categoria não combina com o sentido da linha.';
  end if;
  insert into public.lancamentos (tipo, descricao, valor, categoria_id, conta_id, forma, vencimento, pago_em, origem, observacoes)
  values (case when v.valor > 0 then 'entrada' else 'saida' end,
          coalesce(nullif(trim(p_descricao), ''), nullif(v.descricao, ''), 'Extrato bancário'),
          abs(v.valor), p_categoria, v.conta_id,
          case when v.descricao ilike '%pix%' then 'pix'::public.forma_pagamento else 'transferencia'::public.forma_pagamento end,
          v.data, v.data, 'manual', 'Criado na conciliação bancária: ' || left(v.descricao, 200))
  returning id into v_id;
  update public.extrato_linhas set situacao = 'conciliada', como = 'criado', lancamento_id = v_id,
         conciliado_por = auth.uid(), conciliado_em = now() where id = p_linha;
  return v_id;
end;
$$;
revoke execute on function public.criar_lancamento_da_linha(uuid, text, uuid) from anon, public;
grant execute on function public.criar_lancamento_da_linha(uuid, text, uuid) to authenticated;

-- Ignorar com motivo (transferência entre contas da própria oficina, estorno do banco já desfeito...).
create or replace function public.ignorar_linha(p_linha uuid, p_motivo text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform public.linha_pendente(p_linha);
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Diga por que essa linha fica de fora.'; end if;
  update public.extrato_linhas set situacao = 'ignorada', como = null, conciliado_por = auth.uid(), conciliado_em = now(),
         observacao = trim(p_motivo) where id = p_linha;
end;
$$;
revoke execute on function public.ignorar_linha(uuid, text) from anon, public;
grant execute on function public.ignorar_linha(uuid, text) to authenticated;

-- Desfazer: a linha volta a pendente; recebíveis baixados por ela voltam a previstos.
-- Lançamento criado pela conciliação continua existindo (apague no financeiro se foi engano).
create or replace function public.desfazer_conciliacao(p_linha uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v public.extrato_linhas;
begin
  if not public.eh_dono() then raise exception 'Só o dono faz a conciliação.' using errcode = '42501'; end if;
  select * into v from public.extrato_linhas where id = p_linha for update;
  if not found then raise exception 'Linha do extrato não encontrada.'; end if;
  if v.situacao = 'pendente' then raise exception 'Essa linha já está pendente.'; end if;
  update public.recebiveis_cartao set situacao = 'previsto', liquidado_em = null, liquidado_por = null, extrato_linha_id = null
   where extrato_linha_id = p_linha;
  update public.extrato_linhas set situacao = 'pendente', como = null, lancamento_id = null, conciliado_por = null,
         conciliado_em = null, observacao = null where id = p_linha;
end;
$$;
revoke execute on function public.desfazer_conciliacao(uuid) from anon, public;
grant execute on function public.desfazer_conciliacao(uuid) to authenticated;

-- Recebível baixado pelo extrato só volta desfazendo a conciliação (senão a linha fica sem par).
create or replace function public.reabrir_recebivel(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.eh_dono() then raise exception 'Só o dono marca recebíveis.' using errcode = '42501'; end if;
  if exists (select 1 from public.recebiveis_cartao where id = p_id and extrato_linha_id is not null) then
    raise exception 'Esse recebível foi baixado pela conciliação bancária. Desfaça por lá.';
  end if;
  update public.recebiveis_cartao set situacao = 'previsto', liquidado_em = null, liquidado_por = null
   where id = p_id and situacao = 'liquidado';
  if not found then raise exception 'Esse recebível não está marcado como recebido.'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fechamento do período: divergências que precisam ser resolvidas antes de fechar o mês.
--   linhas_pendentes: no banco e não no sistema;
--   sem_extrato: lançamentos pagos da conta (fora cartão e dinheiro) que o banco não mostra,
--                só dentro do período coberto pelos extratos importados;
--   recebiveis_atrasados: repasses de cartão com data passada que não apareceram;
--   saldo: saldo do sistema no último dia x saldo informado no último extrato que termina no período.
create or replace function public.fechamento_conciliacao(p_conta uuid, p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_cob_ini date;
  v_cob_fim date;
  v_ext public.extratos;
  v_saldo_sistema numeric;
  r jsonb;
begin
  if not public.eh_dono() then raise exception 'Só o dono faz a conciliação.' using errcode = '42501'; end if;
  select greatest(min(inicio), p_de), least(max(fim), p_ate) into v_cob_ini, v_cob_fim
    from public.extratos where conta_id = p_conta and inicio <= p_ate and fim >= p_de;
  select * into v_ext from public.extratos
   where conta_id = p_conta and fim between p_de and p_ate and saldo_final is not null
   order by fim desc, criado_em desc limit 1;
  if v_ext.id is not null then
    select c.saldo_inicial + coalesce(sum(case when l.tipo = 'entrada' then l.valor - coalesce(l.taxa_cartao, 0) else -l.valor end), 0)
      into v_saldo_sistema
      from public.contas c left join public.lancamentos l on l.conta_id = c.id and l.pago_em is not null and l.pago_em <= v_ext.fim
     where c.id = p_conta group by c.saldo_inicial;
  end if;

  select jsonb_build_object(
    'cobertura', jsonb_build_object('de', v_cob_ini, 'ate', v_cob_fim),
    'linhas', (select jsonb_build_object(
                 'total', count(*),
                 'conciliadas', count(*) filter (where situacao = 'conciliada'),
                 'ignoradas', count(*) filter (where situacao = 'ignorada'),
                 'pendentes', count(*) filter (where situacao = 'pendente'),
                 'pendentes_entrada', coalesce(sum(valor) filter (where situacao = 'pendente' and valor > 0), 0),
                 'pendentes_saida', coalesce(-sum(valor) filter (where situacao = 'pendente' and valor < 0), 0))
                 from public.extrato_linhas where conta_id = p_conta and data between p_de and p_ate),
    'sem_extrato', (select jsonb_build_object('quantidade', count(*),
                     'entradas', coalesce(sum(l.valor) filter (where l.tipo = 'entrada'), 0),
                     'saidas', coalesce(sum(l.valor) filter (where l.tipo = 'saida'), 0))
                     from public.lancamentos l
                    where v_cob_ini is not null and l.conta_id = p_conta and l.pago_em between v_cob_ini and v_cob_fim
                      and coalesce(l.forma::text, '') not in ('debito', 'credito', 'dinheiro')
                      and not exists (select 1 from public.extrato_linhas x where x.lancamento_id = l.id)),
    'recebiveis_atrasados', (select jsonb_build_object('quantidade', count(*), 'valor', coalesce(sum(valor_liquido), 0))
                              from public.recebiveis_cartao
                             where situacao = 'previsto' and previsto_para between p_de and least(p_ate, (now() at time zone 'America/Sao_Paulo')::date - 1)),
    'saldo', case when v_ext.id is null then null else jsonb_build_object(
               'data', v_ext.fim, 'banco', v_ext.saldo_final, 'sistema', v_saldo_sistema,
               'diferenca', v_ext.saldo_final - v_saldo_sistema) end
  ) into r;
  return r;
end;
$$;
revoke execute on function public.fechamento_conciliacao(uuid, date, date) from anon, public;
grant execute on function public.fechamento_conciliacao(uuid, date, date) to authenticated;
