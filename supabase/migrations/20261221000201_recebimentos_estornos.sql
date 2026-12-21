-- Frente B da auditoria de 21/12/2026: recebimentos de OS, estornos e cancelamento de venda.
-- Itens do relatório: 01 (pagamento reaberto quitava a OS), 02 (receber duas vezes), 03 (cancelar
-- venda apagava movimentos), 05 (desconto/juros no recebimento), 06 (taxa de cartão no saldo das
-- contas) e 10 (resíduo de arredondamento no saldo).
--
-- Regras novas:
-- * Saldo da OS numa função só (saldo_os): conta apenas recebimentos pagos (pago_em preenchido)
--   e não estornados. Cada recebimento abate da dívida: valor − juros + desconto.
--   valor = dinheiro que entrou; juros = parte do valor que é juros; desconto = abatimento dado
--   na hora de receber (não é dinheiro). Tudo em numeric (centavos exatos) e devolvido também em
--   centavos inteiros.
-- * Recebimento só pela função receber_os: trava a OS, recalcula o saldo na mesma transação e
--   usa uma chave única por envio (repetir o mesmo envio não cria outro lançamento). Valor acima
--   do que falta: em dinheiro vira troco (grava só o necessário); nas outras formas é recusado.
-- * Estorno não apaga mais: cria um lançamento de saída ligado ao original (estorno_de), com
--   motivo, quem e quando, na data de hoje. O fechamento do dia original fica intacto.
-- * Cancelar venda do balcão: estorna os recebimentos e devolve as peças ao estoque com
--   movimentos novos; a venda continua registrada como cancelada, com motivo.
-- * saldo_contas desconta a taxa da máquina de cartão (o que a operadora repassa).

-- ---------------------------------------------------------------------------
-- Colunas novas
alter table public.lancamentos
  add column if not exists chave_recebimento uuid,
  add column if not exists estorno_de uuid references public.lancamentos (id),
  add column if not exists motivo_estorno text;
create unique index if not exists lancamentos_chave_recebimento_idx
  on public.lancamentos (chave_recebimento) where chave_recebimento is not null;
-- Um estorno por lançamento.
create unique index if not exists lancamentos_estorno_de_idx
  on public.lancamentos (estorno_de) where estorno_de is not null;

alter table public.vendas
  add column if not exists cancelada_em timestamptz,
  add column if not exists cancelada_por uuid references public.usuarios (id) on delete set null,
  add column if not exists motivo_cancelamento text;

-- ---------------------------------------------------------------------------
-- Saldo da OS (fonte única para tela da OS, quadro, painel e testes).
create or replace function public.saldo_os(p_os uuid)
returns table (total numeric, recebido numeric, abatido numeric, saldo numeric, credito numeric, saldo_centavos bigint)
language sql stable security invoker set search_path = ''
as $$
  with o as (
    select coalesce(total_liquido, 0)::numeric(12, 2) as total from public.ordens_servico where id = p_os
  ), r as (
    select coalesce(sum(l.valor), 0)::numeric(12, 2) as recebido,
           coalesce(sum(l.valor - l.juros + l.desconto), 0)::numeric(12, 2) as abatido
      from public.lancamentos l
     where l.os_id = p_os
       and l.tipo = 'entrada'
       and l.pago_em is not null
       and l.estorno_de is null
       and not exists (select 1 from public.lancamentos e where e.estorno_de = l.id)
  )
  select o.total, r.recebido, r.abatido,
         greatest(o.total - r.abatido, 0)::numeric(12, 2),
         greatest(r.abatido - o.total, 0)::numeric(12, 2),
         (greatest(o.total - r.abatido, 0) * 100)::bigint
    from o, r
$$;
revoke execute on function public.saldo_os(uuid) from anon, public;
grant execute on function public.saldo_os(uuid) to authenticated;

-- A visão antiga passa a usar a mesma regra (abatido) e mostra o saldo.
create or replace view public.os_recebido with (security_invoker = true) as
select o.id as os_id,
       coalesce(sum(l.valor - l.juros + l.desconto) filter (
         where l.tipo = 'entrada' and l.pago_em is not null and l.estorno_de is null
           and not exists (select 1 from public.lancamentos e where e.estorno_de = l.id)
       ), 0)::numeric(12, 2) as recebido
  from public.ordens_servico o
  left join public.lancamentos l on l.os_id = o.id
 group by o.id;

-- ---------------------------------------------------------------------------
-- Recebimento de OS
create or replace function public.receber_os(
  p_os uuid,
  p_chave uuid,
  p_forma public.forma_pagamento,
  p_valor numeric,
  p_juros numeric default 0,
  p_desconto numeric default 0,
  p_conta uuid default null,
  p_maquina uuid default null,
  p_parcelas integer default 1
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_os public.ordens_servico;
  v_existente public.lancamentos;
  v_valor numeric(12, 2) := round(coalesce(p_valor, 0), 2);
  v_juros numeric(12, 2) := round(coalesce(p_juros, 0), 2);
  v_desconto numeric(12, 2) := round(coalesce(p_desconto, 0), 2);
  v_saldo numeric(12, 2);
  v_abate numeric(12, 2);
  v_troco numeric(12, 2) := 0;
  v_caixa uuid;
  v_maquina uuid;
  v_taxa numeric(12, 2) := 0;
  v_pct numeric;
  v_parcelas integer;
  v_id uuid;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.eh_balcao() then
    raise exception 'Só dono e atendente recebem pagamentos.' using errcode = '42501';
  end if;
  if p_chave is null then raise exception 'Recebimento sem identificador. Recarregue a página.'; end if;

  -- Trava a OS: dois recebimentos da mesma OS esperam um pelo outro.
  select * into v_os from public.ordens_servico where id = p_os for update;
  if not found then raise exception 'OS não encontrada.'; end if;

  -- Mesmo envio repetido (clique duplo, rede que reenviou): devolve o que já foi gravado.
  select * into v_existente from public.lancamentos where chave_recebimento = p_chave;
  if found then
    if v_existente.os_id is distinct from p_os then raise exception 'Identificador de recebimento já usado.'; end if;
    return jsonb_build_object('id', v_existente.id, 'repetido', true, 'troco', 0,
                              'saldo', (select s.saldo from public.saldo_os(p_os) s));
  end if;

  if v_os.situacao = 'cancelada' then raise exception 'OS cancelada não recebe pagamento.'; end if;
  if v_valor <= 0 then raise exception 'Informe o valor recebido.'; end if;
  if v_juros < 0 or v_desconto < 0 then raise exception 'Juros e desconto precisam ser valores positivos.'; end if;
  if v_juros > v_valor then raise exception 'Os juros não podem passar do valor recebido.'; end if;

  select s.saldo into v_saldo from public.saldo_os(p_os) s;
  if v_saldo <= 0 then raise exception 'Esta OS já está paga.'; end if;
  if v_desconto > v_saldo then
    raise exception 'O desconto (R$ %) passa do que falta (R$ %).', to_char(v_desconto, 'FM999G990D00'), to_char(v_saldo, 'FM999G990D00');
  end if;

  v_abate := v_valor - v_juros + v_desconto;
  if v_abate > v_saldo then
    if p_forma = 'dinheiro' then
      -- Dinheiro a mais é troco: fica gravado só o que paga a OS.
      v_troco := v_abate - v_saldo;
      v_valor := v_valor - v_troco;
      if v_valor <= 0 then raise exception 'O desconto já cobre o que falta; não há valor a receber.'; end if;
    else
      raise exception 'O valor passa do que falta (R$ %). Confira o valor; em dinheiro o sistema calcula o troco.', to_char(v_saldo, 'FM999G990D00');
    end if;
  end if;

  select id into v_caixa from public.caixas where fechado_em is null limit 1;
  if p_forma = 'dinheiro' and v_caixa is null then
    raise exception 'Para receber em dinheiro, abra o caixa do dia primeiro.';
  end if;

  v_parcelas := case when p_forma = 'credito' then least(greatest(coalesce(p_parcelas, 1), 1), 24) end;
  if p_maquina is not null and p_forma in ('debito', 'credito') then
    select m.id, case when p_forma = 'debito' then m.taxa_debito when v_parcelas > 1 then m.taxa_parcelado else m.taxa_credito end
      into v_maquina, v_pct
      from public.maquinas_cartao m where m.id = p_maquina and m.ativo;
    if v_maquina is not null then v_taxa := round(v_valor * v_pct / 100, 2); end if;
  end if;

  insert into public.lancamentos (tipo, descricao, valor, forma, parcelas, maquina_id, taxa_cartao, juros, desconto,
                                  conta_id, categoria_id, os_id, cliente_id, caixa_id, pago_em, vencimento, origem, chave_recebimento)
  values ('entrada', 'OS #' || v_os.numero, v_valor, p_forma, v_parcelas, v_maquina, v_taxa, v_juros, v_desconto,
          coalesce(p_conta, (select c.id from public.contas c where c.ativo and p_forma = any (c.formas) order by c.criado_em limit 1)),
          (select c.id from public.categorias c where c.tipo = 'entrada' and c.nome = 'Serviços (OS)'),
          p_os, v_os.cliente_id, v_caixa, v_hoje, v_hoje, 'os', p_chave)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'repetido', false, 'troco', v_troco, 'valor', v_valor,
                            'saldo', (select s.saldo from public.saldo_os(p_os) s));
end;
$$;
revoke execute on function public.receber_os(uuid, uuid, public.forma_pagamento, numeric, numeric, numeric, uuid, uuid, integer) from anon, public;
grant execute on function public.receber_os(uuid, uuid, public.forma_pagamento, numeric, numeric, numeric, uuid, uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Estorno vinculado (interno: usado pelo estorno de recebimento e pelo cancelamento de venda).
create or replace function public.estornar_lancamento_interno(p_lancamento uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_l public.lancamentos;
  v_caixa uuid;
  v_id uuid;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into v_l from public.lancamentos where id = p_lancamento for update;
  if not found then raise exception 'Lançamento não encontrado.'; end if;
  if v_l.tipo <> 'entrada' or v_l.estorno_de is not null then raise exception 'Só recebimentos podem ser estornados.'; end if;
  if v_l.pago_em is null then raise exception 'Esse lançamento ainda não foi recebido; não há o que estornar.'; end if;
  if exists (select 1 from public.lancamentos where estorno_de = p_lancamento) then
    raise exception 'Esse recebimento já foi estornado.';
  end if;
  select id into v_caixa from public.caixas where fechado_em is null limit 1;
  if v_l.forma = 'dinheiro' and v_caixa is null then
    raise exception 'Para devolver dinheiro, abra o caixa do dia primeiro.';
  end if;
  insert into public.lancamentos (tipo, descricao, valor, forma, conta_id, categoria_id, os_id, venda_id, cliente_id,
                                  caixa_id, pago_em, vencimento, origem, estorno_de, motivo_estorno, observacoes)
  values ('saida', 'Estorno: ' || v_l.descricao, v_l.valor, v_l.forma, v_l.conta_id, v_l.categoria_id, v_l.os_id, v_l.venda_id,
          v_l.cliente_id, v_caixa, v_hoje, v_hoje, v_l.origem, v_l.id, p_motivo,
          'Estorno do recebimento de ' || to_char(v_l.pago_em, 'DD/MM/YYYY'))
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.estornar_lancamento_interno(uuid, text) from anon, authenticated, public;

create or replace function public.estornar_recebimento(p_lancamento uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_os uuid;
begin
  if not public.eh_dono() then raise exception 'Só o dono pode estornar um recebimento.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo do estorno.'; end if;
  select os_id into v_os from public.lancamentos where id = p_lancamento;
  if v_os is not null then
    perform 1 from public.ordens_servico where id = v_os for update; -- mesma trava do recebimento
  end if;
  return public.estornar_lancamento_interno(p_lancamento, trim(p_motivo));
end;
$$;
revoke execute on function public.estornar_recebimento(uuid, text) from anon, public;
grant execute on function public.estornar_recebimento(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Cancelar venda do balcão: estorna e devolve, sem apagar nada.
drop function if exists public.cancelar_venda(uuid);
create or replace function public.cancelar_venda(p_venda uuid, p_motivo text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_venda public.vendas;
  v_motivo text := coalesce(nullif(trim(p_motivo), ''), 'Cancelamento sem motivo informado');
  l record;
begin
  if not public.eh_dono() then raise exception 'Só o dono cancela vendas.' using errcode = '42501'; end if;
  select * into v_venda from public.vendas where id = p_venda for update;
  if not found then raise exception 'Venda não encontrada.'; end if;
  if v_venda.situacao = 'cancelada' then raise exception 'Essa venda já foi cancelada.'; end if;

  for l in
    select x.id from public.lancamentos x
     where x.venda_id = p_venda and x.tipo = 'entrada' and x.pago_em is not null and x.estorno_de is null
       and not exists (select 1 from public.lancamentos e where e.estorno_de = x.id)
     order by x.criado_em
  loop
    perform public.estornar_lancamento_interno(l.id, 'Venda #' || v_venda.numero || ' cancelada: ' || v_motivo);
  end loop;

  -- Devolve as peças ao estoque com movimentos novos (a saída original continua no histórico).
  insert into public.movimentos_estoque (produto_id, quantidade, custo_unitario, origem, venda_id, observacao)
  select m.produto_id, -m.quantidade, m.custo_unitario, 'balcao', p_venda, 'Cancelamento da venda #' || v_venda.numero
    from public.movimentos_estoque m
   where m.venda_id = p_venda and m.quantidade < 0;

  update public.vendas
     set situacao = 'cancelada', cancelada_em = now(), cancelada_por = auth.uid(), motivo_cancelamento = v_motivo
   where id = p_venda;
end;
$$;
revoke execute on function public.cancelar_venda(uuid, text) from anon, public;
grant execute on function public.cancelar_venda(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Saldo das contas: entrada soma o que a operadora repassa (valor − taxa da máquina).
create or replace view public.saldo_contas with (security_invoker = true) as
select c.id, c.nome, c.tipo, c.ativo,
       c.saldo_inicial + coalesce(sum(case when l.tipo = 'entrada' then l.valor - l.taxa_cartao else -l.valor end)
                                    filter (where l.pago_em is not null), 0) as saldo
  from public.contas c
  left join public.lancamentos l on l.conta_id = c.id
 group by c.id;

-- ---------------------------------------------------------------------------
-- Dados já importados: o importador gravava no recebimento o desconto que já estava no total da OS.
-- Com a regra nova (desconto do lançamento abate a dívida) a OS apareceria com crédito do cliente.
-- Zera esse desconto só quando ele é exatamente o que sobra (conferido em 21/12/2026: 1 lançamento,
-- OS #109, desconto de R$ 394,67 igual ao desconto da OS).
update public.lancamentos l
   set desconto = 0,
       observacoes = coalesce(l.observacoes, '') || '; desconto de R$ ' || to_char(l.desconto, 'FM999G990D00') || ' já no total da OS'
 where l.desconto > 0 and l.os_id is not null and l.tipo = 'entrada'
   and l.observacoes like 'Importado do OficinaSystem%'
   and (select s.credito from public.saldo_os(l.os_id) s) >= l.desconto;
