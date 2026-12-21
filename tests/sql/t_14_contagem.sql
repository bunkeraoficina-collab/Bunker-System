-- Item 14: contagem física acerta o saldo para o número contado, uma vez, dentro da transação.
\ir _base.sql
insert into public.movimentos_estoque (produto_id, quantidade, origem) values ('40000000-0000-0000-0000-000000000001', 5, 'ajuste');
select teste.como('atendente@teste');
select teste.confere(public.ajustar_estoque_para('40000000-0000-0000-0000-000000000001', 8, null) = 3, 'contagem de 8 sobre saldo 5 lança +3');
select teste.confere(public.ajustar_estoque_para('40000000-0000-0000-0000-000000000001', 8, null) = 0, 'repetir a mesma contagem não muda nada');
reset role;
select teste.confere((select estoque_atual from public.produtos) = 8, 'saldo final 8 (não 13)');
select teste.confere((select count(*) from public.movimentos_estoque where origem = 'ajuste' and observacao = 'Contagem') = 1, 'um movimento de contagem');
-- Peça que não existe (ou leitura que falha): erro e nada gravado.
select teste.como('dono@teste');
do $$ begin
  perform public.ajustar_estoque_para(gen_random_uuid(), 8, null);
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm = 'Peça não encontrada.', 'peça inexistente recusada');
end $$;
-- Mecânico não ajusta.
select teste.como('mecanico@teste');
do $$ begin
  perform public.ajustar_estoque_para('40000000-0000-0000-0000-000000000001', 1, null);
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'Só dono e atendente%', 'mecânico recusado');
end $$;
reset role;
select teste.confere((select estoque_atual from public.produtos) = 8, 'saldo continua 8');
-- Venda acontecendo junto com a contagem: a contagem espera a venda e acerta para o número contado.
select dblink_connect('a', :'conexao');
select dblink_exec('a', 'begin');
select dblink_exec('a', $$insert into public.movimentos_estoque (produto_id, quantidade, origem) values ('40000000-0000-0000-0000-000000000001', -1, 'balcao')$$);
select dblink_connect('b', :'conexao');
select dblink_send_query('b', $$select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false), public.ajustar_estoque_para('40000000-0000-0000-0000-000000000001', 6, null)$$);
select pg_sleep(0.5);
select dblink_exec('a', 'commit');
select teste.confere((select d from dblink_get_result('b') as t(s text, d numeric)) = -1, 'contagem lê o saldo depois da venda (7 → 6)');
select dblink_disconnect('a'); select dblink_disconnect('b');
select teste.confere((select estoque_atual from public.produtos) = 6, 'saldo final é o contado');
