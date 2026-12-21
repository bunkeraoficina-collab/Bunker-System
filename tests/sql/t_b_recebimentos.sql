-- Frente B, migração 20261221000201: recebimento de OS, estornos e cancelamento de venda.
-- Itens da auditoria: 01 (reaberto quitava a OS), 02 (receber duas vezes), 03 (cancelar venda
-- apagava movimentos), 05 (desconto/juros), 06 (taxa de cartão no saldo da conta), 10 (centavos).
-- Roda como o papel "authenticated" (com RLS), entrando como dono ou atendente.
\ir _base.sql
-- OS nova com um serviço de valor X (criada como superusuário, fora do teste de permissão).
create function teste.nova_os(p_total numeric) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  insert into public.ordens_servico (cliente_id, moto_id) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001') returning id into v;
  insert into public.itens_os (os_id, tipo, descricao, valor_unitario) values (v, 'servico', 'Serviço teste', p_total);
  return v;
end $$;
grant execute on function teste.nova_os(numeric) to authenticated;
select teste.como('dono@teste');

-- 01: pagamento reaberto não quita a OS ----------------------------------------
do $$
declare v_os uuid := teste.nova_os(100); v_l jsonb; s record;
begin
  v_l := public.receber_os(v_os, gen_random_uuid(), 'pix', 100);
  select * into s from public.saldo_os(v_os);
  perform teste.confere(s.saldo = 0, '01 OS de R$100 recebida no Pix fica com saldo 0');
  -- O dono reabre o lançamento no financeiro (pago_em vazio).
  update public.lancamentos set pago_em = null where id = (v_l->>'id')::uuid;
  select * into s from public.saldo_os(v_os);
  perform teste.confere(s.saldo = 100 and s.saldo_centavos = 10000, '01 reabrir a entrada devolve R$100 ao saldo devedor');
  perform teste.confere((select recebido from public.os_recebido where os_id = v_os) = 0, '01 visão os_recebido usa a mesma regra');
end $$;

-- 02: receber duas vezes --------------------------------------------------------
do $$
declare v_os uuid := teste.nova_os(100); v_chave uuid := gen_random_uuid(); r1 jsonb; r2 jsonb; n int;
begin
  r1 := public.receber_os(v_os, v_chave, 'pix', 100);
  r2 := public.receber_os(v_os, v_chave, 'pix', 100); -- mesmo envio repetido
  select count(*) into n from public.lancamentos where os_id = v_os;
  perform teste.confere(n = 1 and (r2->>'repetido')::boolean and r1->>'id' = r2->>'id', '02 repetir a mesma confirmação produz uma entrada só');
  begin
    perform public.receber_os(v_os, gen_random_uuid(), 'pix', 100);
    perform teste.confere(false, '02 segundo recebimento numa OS paga deveria ser recusado');
  exception when raise_exception then
    perform teste.confere(sqlerrm like '%já está paga%', '02 segundo recebimento numa OS paga é recusado');
  end;
end $$;

do $$
declare v_os uuid := teste.nova_os(100); r jsonb;
begin
  begin
    perform public.receber_os(v_os, gen_random_uuid(), 'pix', 150);
    perform teste.confere(false, '02 Pix acima do saldo deveria ser recusado');
  exception when raise_exception then
    perform teste.confere(sqlerrm like '%passa do que falta%', '02 Pix acima do que falta é recusado (não esconde excedente)');
  end;
  insert into public.caixas (saldo_inicial) values (50);
  r := public.receber_os(v_os, gen_random_uuid(), 'dinheiro', 150);
  perform teste.confere((r->>'troco')::numeric = 50 and (r->>'valor')::numeric = 100, '02 dinheiro a mais vira troco de R$50 e grava R$100');
  perform teste.confere((select saldo from public.saldo_os(v_os)) = 0, '02 OS paga após o troco');
end $$;

-- 05: desconto e juros no recebimento -------------------------------------------
do $$
declare v_os uuid := teste.nova_os(100); s record; v_caixa_antes numeric; v_caixa_depois numeric;
begin
  select saldo into v_caixa_antes from public.saldo_contas where nome = 'Conta bancária';
  perform public.receber_os(v_os, gen_random_uuid(), 'pix', 90, 0, 10);
  select * into s from public.saldo_os(v_os);
  select saldo into v_caixa_depois from public.saldo_contas where nome = 'Conta bancária';
  perform teste.confere(s.saldo = 0 and s.recebido = 90 and s.abatido = 100, '05 R$90 + R$10 de desconto quitam a OS de R$100');
  perform teste.confere(v_caixa_depois - v_caixa_antes = 90, '05 a conta sobe R$90');
end $$;

do $$
declare v_os uuid := teste.nova_os(100); s record;
begin
  perform public.receber_os(v_os, gen_random_uuid(), 'pix', 110, 10, 0);
  select * into s from public.saldo_os(v_os);
  perform teste.confere(s.saldo = 0 and s.credito = 0 and s.recebido = 110, '05 R$110 com R$10 de juros quitam R$100 sem crédito falso');
  begin
    perform public.receber_os(teste.nova_os(100), gen_random_uuid(), 'pix', 50, 0, 120);
    perform teste.confere(false, '05 desconto maior que o saldo deveria ser recusado');
  exception when raise_exception then
    perform teste.confere(sqlerrm like '%desconto%', '05 desconto maior que o saldo é recusado');
  end;
end $$;

-- 10: centavos sem resíduo ------------------------------------------------------
do $$
declare v_os uuid := teste.nova_os(0.80); s record;
begin
  perform public.receber_os(v_os, gen_random_uuid(), 'pix', 0.10);
  perform public.receber_os(v_os, gen_random_uuid(), 'pix', 0.70);
  select * into s from public.saldo_os(v_os);
  perform teste.confere(s.saldo = 0 and s.saldo_centavos = 0, '10 R$0,10 + R$0,70 quitam R$0,80 sem resíduo');
end $$;

-- Estorno de recebimento: vinculado, com motivo, sem apagar -----------------------
do $$
declare v_os uuid := teste.nova_os(100); r jsonb; v_est uuid; n int;
begin
  r := public.receber_os(v_os, gen_random_uuid(), 'pix', 100);
  begin
    perform public.estornar_recebimento((r->>'id')::uuid, '');
    perform teste.confere(false, 'estorno sem motivo deveria ser recusado');
  exception when raise_exception then
    perform teste.confere(true, 'estorno sem motivo é recusado');
  end;
  v_est := public.estornar_recebimento((r->>'id')::uuid, 'Cliente desistiu');
  perform teste.confere((select saldo from public.saldo_os(v_os)) = 100, 'estorno devolve o saldo da OS');
  select count(*) into n from public.lancamentos where id = (r->>'id')::uuid;
  perform teste.confere(n = 1, 'o recebimento original continua gravado');
  perform teste.confere((select estorno_de from public.lancamentos where id = v_est) = (r->>'id')::uuid, 'estorno aponta para o original');
  begin
    perform public.estornar_recebimento((r->>'id')::uuid, 'de novo');
    perform teste.confere(false, 'estornar duas vezes deveria ser recusado');
  exception when raise_exception then
    perform teste.confere(sqlerrm like '%já foi estornado%', 'estornar duas vezes é recusado');
  end;
end $$;

-- Atendente não estorna.
reset role;
select teste.como('atendente@teste');
do $$
declare r jsonb := public.receber_os(teste.nova_os(20), gen_random_uuid(), 'pix', 20);
begin
  perform teste.confere(true, 'atendente recebe pela função');
  begin
    perform public.estornar_recebimento((r->>'id')::uuid, 'tentativa');
    perform teste.confere(false, 'atendente não deveria estornar');
  exception when others then
    perform teste.confere(sqlstate = '42501', 'atendente não estorna');
  end;
end $$;
reset role;
select teste.como('dono@teste');

-- 03: cancelar venda preserva o período anterior ---------------------------------
do $$
declare v_prod uuid; v_num int; v_venda uuid; v_ontem date := (now() at time zone 'America/Sao_Paulo')::date - 1;
        v_ontem_entradas numeric; n_mov int; v_estoque numeric;
begin
  insert into public.produtos (descricao, custo, preco_venda, estoque_atual) values ('Vela', 10, 30, 5) returning id into v_prod;
  v_num := public.finalizar_venda(jsonb_build_array(jsonb_build_object('produto_id', v_prod, 'quantidade', 2, 'valor_unitario', 30)),
                                  jsonb_build_array(jsonb_build_object('forma', 'pix', 'valor', 60)), null, 0);
  select id into v_venda from public.vendas where numero = v_num;
  -- Simula que a venda foi ontem (dia já fechado).
  update public.lancamentos set pago_em = v_ontem, vencimento = v_ontem where venda_id = v_venda;
  select coalesce(sum(valor), 0) into v_ontem_entradas from public.lancamentos where pago_em = v_ontem and tipo = 'entrada';

  perform public.cancelar_venda(v_venda, 'Peça errada');
  perform teste.confere((select coalesce(sum(valor), 0) from public.lancamentos where pago_em = v_ontem and tipo = 'entrada') = v_ontem_entradas,
                          '03 cancelar hoje não muda as entradas de ontem');
  perform teste.confere((select count(*) from public.lancamentos where venda_id = v_venda and tipo = 'saida'
                             and pago_em = (now() at time zone 'America/Sao_Paulo')::date and estorno_de is not null) = 1,
                          '03 estorno registrado hoje, uma vez, vinculado');
  select count(*) into n_mov from public.movimentos_estoque where venda_id = v_venda;
  select estoque_atual into v_estoque from public.produtos where id = v_prod;
  perform teste.confere(n_mov = 2 and v_estoque = 5, '03 saída original preservada e peças devolvidas (estoque volta a 5)');
  perform teste.confere((select situacao = 'cancelada' and motivo_cancelamento = 'Peça errada' and cancelada_por is not null from public.vendas where id = v_venda),
                          '03 venda fica cancelada com motivo e responsável');
  begin
    perform public.cancelar_venda(v_venda, 'de novo');
    perform teste.confere(false, '03 cancelar duas vezes deveria ser recusado');
  exception when raise_exception then
    perform teste.confere(sqlerrm like '%já foi cancelada%', '03 cancelar duas vezes é recusado (ajuste só uma vez)');
  end;
end $$;

-- 06: taxa de cartão no saldo da conta ------------------------------------------
do $$
declare v_os uuid := teste.nova_os(100); v_maq uuid; antes numeric; depois numeric; r jsonb;
begin
  insert into public.maquinas_cartao (nome, taxa_debito) values ('Maquina teste', 3) returning id into v_maq;
  select saldo into antes from public.saldo_contas where nome = 'Maquininha';
  r := public.receber_os(v_os, gen_random_uuid(), 'debito', 100, 0, 0, null, v_maq);
  select saldo into depois from public.saldo_contas where nome = 'Maquininha';
  perform teste.confere((select taxa_cartao from public.lancamentos where id = (r->>'id')::uuid) = 3, '06 taxa de R$3 registrada no recebimento');
  perform teste.confere(depois - antes = 97, '06 a conta da maquininha recebe R$97 (repasse)');
  perform teste.confere((select saldo from public.saldo_os(v_os)) = 0, '06 a OS fica quitada pelo valor bruto');
end $$;

-- Mecânico e sem login --------------------------------------------------------------
reset role;
select teste.como('mecanico@teste');
do $$ begin
  perform public.receber_os(teste.nova_os(10), gen_random_uuid(), 'pix', 10);
  perform teste.confere(false, 'mecânico não deveria receber');
exception when others then
  perform teste.confere(sqlstate = '42501', 'mecânico não recebe');
end $$;
do $$ begin
  perform teste.confere(not exists (select 1 from public.lancamentos), 'mecânico não enxerga lançamentos');
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role authenticated;
do $$ begin
  perform public.receber_os(teste.nova_os(10), gen_random_uuid(), 'pix', 10);
  perform teste.confere(false, 'sem login não deveria receber');
exception when others then
  perform teste.confere(sqlstate = '42501', 'sem login não recebe');
end $$;

-- 02 simultâneo: duas sessões recebem R$100 da mesma OS de R$100 ao mesmo tempo ------------
reset role;
select teste.nova_os(100) as os_conc \gset
select dblink_connect('c1', :'conexao'), dblink_connect('c2', :'conexao');
select dblink_exec('c1', $$set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d'$$);
select dblink_exec('c2', $$set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a'$$);
select dblink_exec('c1', 'begin');
select * from dblink('c1', format($$select public.receber_os(%L, gen_random_uuid(), 'pix', 100)::text$$, :'os_conc')) as t(r text);
-- A segunda sessão fica esperando a trava da OS...
select dblink_send_query('c2', format($$select public.receber_os(%L, gen_random_uuid(), 'pix', 100)::text$$, :'os_conc'));
select pg_sleep(0.3);
select dblink_exec('c1', 'commit');
do $$
declare v_erro text;
begin
  begin
    perform * from dblink_get_result('c2') as t(r text);
  exception when others then v_erro := sqlerrm;
  end;
  perform teste.confere(v_erro like '%já está paga%', '02 simultâneo: a segunda sessão espera e é recusada (' || coalesce(v_erro, 'sem erro') || ')');
end $$;
select teste.confere((select count(*) from public.lancamentos where os_id = :'os_conc') = 1, '02 simultâneo: uma entrada só');
select dblink_disconnect('c1'), dblink_disconnect('c2');

-- Desconto importado em dobro (desconto da OS repetido no recebimento) é corrigido pela migração.
reset role;
do $$
declare v_os uuid := teste.nova_os(100); v_l uuid; s record;
begin
  update public.ordens_servico set desconto = 10 where id = v_os;
  insert into public.lancamentos (tipo, descricao, valor, desconto, os_id, pago_em, origem, observacoes)
  values ('entrada', 'OS importada', 90, 10, v_os, current_date, 'importacao', 'Importado do OficinaSystem (pagamento 1)') returning id into v_l;
  select * into s from public.saldo_os(v_os);
  perform teste.confere(s.credito = 10, 'antes da correção: desconto em dobro gera crédito falso de R$10');
  update public.lancamentos l
     set desconto = 0, observacoes = coalesce(l.observacoes, '') || '; desconto já no total da OS'
   where l.desconto > 0 and l.os_id is not null and l.tipo = 'entrada' and l.observacoes like 'Importado do OficinaSystem%'
     and (select x.credito from public.saldo_os(l.os_id) x) >= l.desconto;
  select * into s from public.saldo_os(v_os);
  perform teste.confere(s.saldo = 0 and s.credito = 0, 'depois da correção: OS paga, sem crédito');
end $$;
