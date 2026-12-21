-- Frente D, migração 20261221000401: conciliação bancária e de Pix.
\ir _base.sql
-- Conta do banco e lançamentos já feitos no sistema.
insert into public.contas (id, nome, tipo, formas, saldo_inicial) values ('60000000-0000-0000-0000-000000000001', 'Banco teste', 'banco', '{pix}', 1000);
insert into public.maquinas_cartao (id, nome, operadora, taxa_debito, dias_debito, conta_id)
values ('50000000-0000-0000-0000-000000000001', 'Stone', 'Stone', 2, 1, '60000000-0000-0000-0000-000000000001');
insert into public.lancamentos (id, tipo, descricao, valor, conta_id, forma, vencimento, pago_em) values
  ('70000000-0000-0000-0000-000000000001', 'entrada', 'OS #1 Pix', 150, '60000000-0000-0000-0000-000000000001', 'pix', '2026-12-14', '2026-12-14'),
  ('70000000-0000-0000-0000-000000000002', 'saida', 'Fornecedor', 350.50, '60000000-0000-0000-0000-000000000001', 'boleto', '2026-12-15', '2026-12-15'),
  ('70000000-0000-0000-0000-000000000003', 'entrada', 'Pix que o banco não mostra', 80, '60000000-0000-0000-0000-000000000001', 'pix', '2026-12-15', '2026-12-15'),
  ('70000000-0000-0000-0000-000000000004', 'saida', 'Aluguel em aberto', 900, '60000000-0000-0000-0000-000000000001', 'transferencia', '2026-12-16', null);
-- Duas vendas no débito no mesmo dia (2% de taxa): R$ 100 → 98 e R$ 50 → 49; repasse junto de R$ 147.
insert into public.lancamentos (tipo, descricao, valor, conta_id, forma, maquina_id, taxa_cartao, vencimento, pago_em) values
  ('entrada', 'Débito 1', 100, '60000000-0000-0000-0000-000000000001', 'debito', '50000000-0000-0000-0000-000000000001', 2, '2026-12-14', '2026-12-14'),
  ('entrada', 'Débito 2', 50, '60000000-0000-0000-0000-000000000001', 'debito', '50000000-0000-0000-0000-000000000001', 1, '2026-12-14', '2026-12-14');
select teste.confere((select count(*) from public.recebiveis_cartao where previsto_para = '2026-12-15') = 2, 'dois recebíveis previstos para 15/12');

create function teste.linhas() returns jsonb language sql as $$
  select '[
    {"data":"2026-12-15","valor":150,"descricao":"PIX RECEBIDO","chave":"fitid:1"},
    {"data":"2026-12-15","valor":-350.5,"descricao":"PAGTO BOLETO","chave":"fitid:2"},
    {"data":"2026-12-15","valor":147,"descricao":"STONE REPASSE","chave":"fitid:3"},
    {"data":"2026-12-16","valor":-12.9,"descricao":"TARIFA PACOTE","chave":"fitid:4"},
    {"data":"2026-12-16","valor":-900,"descricao":"TED ALUGUEL","chave":"fitid:5"},
    {"data":"2026-12-17","valor":500,"descricao":"TRANSF ENTRE CONTAS","chave":"fitid:6"}
  ]'::jsonb
$$;
grant execute on function teste.linhas() to authenticated;

-- Atendente não importa.
select teste.como('atendente@teste');
do $$ begin
  perform public.importar_extrato('60000000-0000-0000-0000-000000000001', 'x.ofx', 'ofx', '2026-12-14', '2026-12-17', 0, teste.linhas());
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'Só o dono%', 'atendente não importa extrato');
end $$;

select teste.como('dono@teste');
select set_config('teste.r', public.importar_extrato('60000000-0000-0000-0000-000000000001', 'dez.ofx', 'ofx', '2026-12-14', '2026-12-17', 485.60, teste.linhas())::text, false);
select teste.confere((current_setting('teste.r')::jsonb->>'novas')::int = 6 and (current_setting('teste.r')::jsonb->>'casadas')::int = 3,
                     '6 linhas novas, 3 casadas sozinhas (Pix, boleto, repasse do cartão)');
select teste.confere((select lancamento_id = '70000000-0000-0000-0000-000000000001' from public.extrato_linhas where chave = 'fitid:1'), 'Pix do banco casou com o Pix lançado um dia antes');
select teste.confere((select lancamento_id = '70000000-0000-0000-0000-000000000002' from public.extrato_linhas where chave = 'fitid:2'), 'boleto casou com a saída');
select teste.confere((select count(*) = 2 and bool_and(situacao = 'liquidado' and liquidado_em = '2026-12-15') from public.recebiveis_cartao
                       where extrato_linha_id = (select id from public.extrato_linhas where chave = 'fitid:3')),
                     'repasse de R$ 147 baixou os dois recebíveis do dia (98 + 49)');
select teste.confere((select situacao from public.extrato_linhas where chave = 'fitid:5') = 'pendente', 'aluguel em aberto não casa sozinho (não está pago)');

-- Mesmo arquivo de novo: nada entra duas vezes.
select teste.confere((public.importar_extrato('60000000-0000-0000-0000-000000000001', 'dez.ofx', 'ofx', '2026-12-14', '2026-12-17', 485.60, teste.linhas())->>'novas')::int = 0,
                     'importar o mesmo extrato de novo não duplica linhas');

-- Fechamento: o que falta resolver.
select set_config('teste.f', public.fechamento_conciliacao('60000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31')::text, false);
select teste.confere((current_setting('teste.f')::jsonb #>> '{linhas,pendentes}')::int = 3, 'fechamento: 3 linhas do banco pendentes');
select teste.confere((current_setting('teste.f')::jsonb #>> '{sem_extrato,quantidade}')::int = 1
                     and (current_setting('teste.f')::jsonb #>> '{sem_extrato,entradas}')::numeric = 80,
                     'fechamento: Pix de R$ 80 lançado e que o banco não mostra');

-- Manual: aluguel (estava em aberto) casa e fica pago na data do banco.
select public.conciliar_linha((select id from public.extrato_linhas where chave = 'fitid:5'), '70000000-0000-0000-0000-000000000004');
select teste.confere((select pago_em from public.lancamentos where id = '70000000-0000-0000-0000-000000000004') = '2026-12-16', 'casar à mão marca o aluguel como pago em 16/12');
-- Valor diferente é recusado.
do $$ begin
  perform public.conciliar_linha((select id from public.extrato_linhas where chave = 'fitid:4'), '70000000-0000-0000-0000-000000000003');
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'A linha é uma saída%', 'sentido diferente recusado');
end $$;
-- Tarifa: cria o lançamento a partir da linha.
select public.criar_lancamento_da_linha((select id from public.extrato_linhas where chave = 'fitid:4'), 'Tarifa bancária',
                                        (select id from public.categorias where nome = 'Impostos e taxas'));
select teste.confere((select l.tipo = 'saida' and l.valor = 12.9 and l.pago_em = '2026-12-16' from public.lancamentos l
                       join public.extrato_linhas x on x.lancamento_id = l.id where x.chave = 'fitid:4'), 'tarifa virou saída paga de R$ 12,90');
-- Transferência entre contas: ignorar exige motivo.
do $$ begin
  perform public.ignorar_linha((select id from public.extrato_linhas where chave = 'fitid:6'), '');
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'Diga por que%', 'ignorar sem motivo recusado');
end $$;
select public.ignorar_linha((select id from public.extrato_linhas where chave = 'fitid:6'), 'Transferência da poupança');
-- Saldo: banco 485,60 x sistema = 1000 + 150 - 350,50 + 80 + 98 + 49 - 900 - 12,90 = 113,60 → diferença 372.
select set_config('teste.f', public.fechamento_conciliacao('60000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31')::text, false);
select teste.confere((current_setting('teste.f')::jsonb #>> '{linhas,pendentes}')::int = 0, 'depois de resolver, nenhuma linha pendente');
select teste.confere((current_setting('teste.f')::jsonb #>> '{saldo,sistema}')::numeric = 113.60
                     and (current_setting('teste.f')::jsonb #>> '{saldo,diferenca}')::numeric = 372, 'saldo do sistema x banco com a diferença');

-- Desfazer o repasse: recebíveis voltam a previstos; reabrir recebível direto é recusado enquanto casado.
do $$ begin
  perform public.reabrir_recebivel((select id from public.recebiveis_cartao limit 1));
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like '%conciliação bancária%', 'recebível baixado pelo extrato só volta pela conciliação');
end $$;
select public.desfazer_conciliacao((select id from public.extrato_linhas where chave = 'fitid:3'));
select teste.confere((select bool_and(situacao = 'previsto' and extrato_linha_id is null) from public.recebiveis_cartao), 'desfazer devolve os recebíveis');
-- Casar à mão com os recebíveis escolhidos (soma precisa bater).
do $$ begin
  perform public.conciliar_linha_recebiveis((select id from public.extrato_linhas where chave = 'fitid:3'),
                                            array(select id from public.recebiveis_cartao where valor_liquido = 98));
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'A soma dos recebíveis%', 'soma diferente recusada');
end $$;
select public.conciliar_linha_recebiveis((select id from public.extrato_linhas where chave = 'fitid:3'), array(select id from public.recebiveis_cartao));
select teste.confere((select situacao from public.extrato_linhas where chave = 'fitid:3') = 'conciliada', 'repasse casado à mão');

-- Lançamento apagado: a linha volta a pendente sozinha.
reset role;
delete from public.lancamentos where id = '70000000-0000-0000-0000-000000000002';
select teste.confere((select situacao = 'pendente' and lancamento_id is null from public.extrato_linhas where chave = 'fitid:2'), 'apagar o lançamento devolve a linha para pendente');
-- Escrita direta nas tabelas é barrada.
select teste.como('dono@teste');
do $$ begin
  update public.extrato_linhas set situacao = 'ignorada' where true;
  perform teste.confere(not found, 'dono não altera linha direto pela API');
end $$;
