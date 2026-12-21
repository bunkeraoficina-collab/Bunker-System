-- Frente B, migração 20261221000202: baixa em lote (09), totais no banco (06, 07) e comissões (12, 13).
\ir _base.sql

-- Dados em volume (criados como superusuário) ------------------------------------------
-- 1.001 contas a pagar vencidas de R$ 10,00 (900 do fornecedor A) e 5.001 contas a receber abertas de R$ 1,00.
insert into public.fornecedores (id, nome) values ('50000000-0000-0000-0000-000000000001', 'Fornecedor A');
insert into public.lancamentos (tipo, descricao, valor, vencimento, fornecedor_id)
select 'saida', 'Conta ' || g, 10, current_date - 5, case when g <= 900 then '50000000-0000-0000-0000-000000000001'::uuid end
  from generate_series(1, 1001) g;
insert into public.lancamentos (tipo, descricao, valor, vencimento)
select 'entrada', 'A receber ' || g, 1, current_date + 10 from generate_series(1, 5001) g;

select teste.como('dono@teste');

-- 09: prévia bate com a operação ---------------------------------------------------------
do $$
declare p record; r jsonb; n int;
begin
  select * into p from public.previa_baixa_lote(current_date, null);
  perform teste.confere(p.quantidade = 1001 and p.total = 10010, '09 prévia mostra 1.001 contas e R$ 10.010,00');
  select * into p from public.previa_baixa_lote(current_date, '50000000-0000-0000-0000-000000000001');
  perform teste.confere(p.quantidade = 900 and p.total = 9000, '09 prévia por fornecedor: 900 contas');
  begin
    perform public.baixar_em_lote(current_date, null, 1000, 10000);
    perform teste.confere(false, '09 baixa com prévia desatualizada deveria ser recusada');
  exception when raise_exception then
    perform teste.confere(sqlerrm like 'A lista mudou%', '09 baixa recusada se o conjunto mudou desde a prévia');
  end;
  r := public.baixar_em_lote(current_date, null, 1001, 10010);
  select count(*) into n from public.lancamentos where tipo = 'saida' and pago_em is not null and baixa_lote_id = (r->>'lote')::uuid;
  perform teste.confere(n = 1001 and (r->>'total')::numeric = 10010, '09 baixa marca exatamente as 1.001 da prévia');
  -- Uma conta é reaberta à mão antes de desfazer: o desfazer devolve o resto.
  n := public.desfazer_baixa_lote((r->>'lote')::uuid);
  perform teste.confere(n = 1001, '09 desfazer por lote reabre as 1.001');
  perform teste.confere((select count(*) from public.lancamentos where tipo = 'saida' and pago_em is null) = 1001, '09 tudo em aberto de novo');
  begin
    perform public.desfazer_baixa_lote((r->>'lote')::uuid);
    perform teste.confere(false, '09 desfazer duas vezes deveria ser recusado');
  exception when raise_exception then
    perform teste.confere(true, '09 lote não é desfeito duas vezes');
  end;
end $$;

-- 07: totais agregados no banco (sem corte de linhas) ------------------------------------------
do $$
declare r jsonb;
begin
  r := public.resumo_financeiro(current_date - 30, current_date);
  perform teste.confere((r->>'a_receber')::numeric = (select sum(valor) from public.lancamentos where tipo = 'entrada' and pago_em is null)
                        and (r->>'a_receber')::numeric = 5001, '07 a receber soma as 5.001 contas abertas (R$ 5.001,00)');
  perform teste.confere((r->>'atrasados_qtd')::int = 1001 and (r->>'atrasados_valor')::numeric = 10010, '07 atrasados: 1.001 contas, R$ 10.010,00');
end $$;

-- 06: taxa de cartão como despesa; estorno abate a receita --------------------------------------
reset role;
insert into public.maquinas_cartao (id, nome, taxa_debito) values ('60000000-0000-0000-0000-000000000001', 'Máquina', 3);
insert into public.itens_os (os_id, tipo, descricao, valor_unitario) values ('30000000-0000-0000-0000-000000000001', 'servico', 'Revisão', 100);
select teste.como('dono@teste');
do $$
declare r jsonb; v_rec numeric; v_taxa numeric; v_os uuid;
begin
  perform public.receber_os('30000000-0000-0000-0000-000000000001', gen_random_uuid(), 'debito', 100, 0, 0, null, '60000000-0000-0000-0000-000000000001');
  r := public.resumo_financeiro(current_date, current_date);
  perform teste.confere((r->>'entradas')::numeric = 100 and (r->>'taxas_cartao')::numeric = 3, '06 painel: R$ 100 de receita bruta e R$ 3 de taxa');
  perform teste.confere((select saldo from public.saldo_contas where nome = 'Maquininha') = 97, '06 repasse de R$ 97 na conta da máquina');
  select sum(valor) into v_rec from public.dre_anual(extract(year from current_date)::int) where grupo = 'receita';
  select sum(valor) into v_taxa from public.dre_anual(extract(year from current_date)::int) where rotulo = 'Taxas de cartão (máquina)';
  perform teste.confere(v_rec = 100 and v_taxa = 3, '06 DRE: receita R$ 100 e despesa de taxa R$ 3');
  perform teste.confere((select total from public.resumo_mensal where tipo = 'saida' and mes = date_trunc('month', current_date)::date) >= 3,
                        '06 gráfico mensal conta a taxa como saída');
  perform public.estornar_recebimento((select id from public.lancamentos where os_id = '30000000-0000-0000-0000-000000000001' and tipo = 'entrada'), 'teste de estorno');
  select sum(valor) into v_rec from public.dre_anual(extract(year from current_date)::int) where grupo = 'receita';
  perform teste.confere(coalesce(v_rec, 0) = 0, '06 DRE: estorno abate a receita');
  r := public.resumo_financeiro(current_date, current_date);
  perform teste.confere((r->>'estornos')::numeric = 100 and (r->>'saidas')::numeric = 0, '07 painel separa estorno de despesa');
end $$;

-- 12 e 13: comissão congelada e sem pagar o mesmo serviço duas vezes ------------------------------
reset role;
update public.usuarios set comissao_percentual = 10 where email = 'mecanico@teste';
-- Duas OS entregues: uma no dia 10 e outra no dia 20 do mês passado, com R$ 1.000 de serviço cada.
insert into public.ordens_servico (id, cliente_id, moto_id, mecanico_id, situacao, finalizada_em)
values ('30000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-00000000000e', 'orcamento', null),
       ('30000000-0000-0000-0000-000000000020', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-00000000000e', 'orcamento', null);
insert into public.itens_os (os_id, tipo, descricao, valor_unitario) values
  ('30000000-0000-0000-0000-000000000010', 'servico', 'Motor', 1000),
  ('30000000-0000-0000-0000-000000000010', 'peca', 'Junta', 50),
  ('30000000-0000-0000-0000-000000000020', 'servico', 'Suspensão', 1000);
update public.ordens_servico set situacao = 'entregue', finalizada_em = '2026-11-10 15:00-03' where id = '30000000-0000-0000-0000-000000000010';
update public.ordens_servico set situacao = 'entregue', finalizada_em = '2026-11-20 15:00-03' where id = '30000000-0000-0000-0000-000000000020';
select teste.como('dono@teste');
do $$
declare r jsonb; a record;
begin
  r := public.lancar_comissao('00000000-0000-0000-0000-00000000000e', '2026-11-01', '2026-11-15');
  perform teste.confere((r->>'valor')::numeric = 100 and (r->>'servicos')::int = 1, '12 1ª quinzena: R$ 1.000 × 10% = R$ 100');
  begin
    perform public.lancar_comissao('00000000-0000-0000-0000-00000000000e', '2026-11-01', '2026-11-15');
    perform teste.confere(false, '13 repetir o período deveria ser recusado');
  exception when raise_exception then
    perform teste.confere(sqlerrm like 'Nada novo%', '13 repetir o mesmo período não cria outra conta');
  end;
end $$;

-- O dono muda a taxa para 20% e desativa o mecânico depois do fechamento.
reset role;
update public.usuarios set comissao_percentual = 20, ativo = false where email = 'mecanico@teste';
select teste.como('dono@teste');
do $$
declare r jsonb; a record;
begin
  select * into a from public.apurar_comissoes('2026-11-01', '2026-11-15');
  perform teste.confere(a.nome = 'Mecânico' and a.valor_lancado = 100 and a.base_aberta = 0,
                        '12 período fechado mantém nome e R$ 100 mesmo com 20% e funcionário desativado');
  -- Mês inteiro (sobrepõe a 1ª quinzena): só a OS nova entra, com o percentual de hoje.
  r := public.lancar_comissao('00000000-0000-0000-0000-00000000000e', '2026-11-01', '2026-11-30');
  perform teste.confere((r->>'servicos')::int = 1 and (r->>'valor')::numeric = 200, '13 intervalo sobreposto: só o serviço novo gera despesa');
  perform teste.confere((select count(*) from public.lancamentos where descricao like 'Comissão%') = 2, '13 duas contas a pagar, uma por serviço');
  select * into a from public.apurar_comissoes('2026-11-01', '2026-11-30');
  perform teste.confere(a.valor_lancado = 300 and a.pecas = 50, '12 mês: R$ 300 lançados (100 + 200), peças à parte');
end $$;

-- Apagar a conta a pagar libera os serviços para lançar de novo.
do $$
begin
  delete from public.lancamentos where descricao like 'Comissão%' and valor = 200;
  perform teste.confere((select base_aberta from public.apurar_comissoes('2026-11-01', '2026-11-30')) = 1000, '13 apagar a conta a pagar libera o serviço');
end $$;

-- Atendente não vê nem lança comissão.
reset role;
select teste.como('atendente@teste');
do $$ begin
  perform public.apurar_comissoes('2026-11-01', '2026-11-30');
  perform teste.confere(false, 'atendente não deveria ver comissões');
exception when others then
  perform teste.confere(sqlstate = '42501', 'atendente não vê comissões');
end $$;
