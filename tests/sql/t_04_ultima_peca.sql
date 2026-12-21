-- Item 04: duas sessões vendendo a última peça ao mesmo tempo. Só uma pode concluir.
\ir _base.sql
update public.configuracoes set valor = 'true'::jsonb where chave = 'bloquear_estoque_negativo';
insert into public.movimentos_estoque (produto_id, quantidade, origem) values ('40000000-0000-0000-0000-000000000001', 1, 'ajuste');

select dblink_connect('a', :'conexao');
select dblink_connect('b', :'conexao');
-- Sessão A vende a última unidade e ainda não confirmou.
select dblink_exec('a', 'begin');
select dblink_exec('a', $$insert into public.movimentos_estoque (produto_id, quantidade, origem) values ('40000000-0000-0000-0000-000000000001', -1, 'balcao')$$);
-- Sessão B tenta vender a mesma unidade (fica esperando a A).
select dblink_send_query('b', $$insert into public.movimentos_estoque (produto_id, quantidade, origem) values ('40000000-0000-0000-0000-000000000001', -1, 'balcao')$$);
select pg_sleep(0.5);
select dblink_exec('a', 'commit');
-- Resultado da B: tem que ser recusada.
do $$
declare v_erro text;
begin
  begin
    perform * from dblink_get_result('b') as t(r text);
  exception when others then v_erro := sqlerrm;
  end;
  perform teste.confere(v_erro like '%Estoque insuficiente%', 'segunda venda recusada (' || coalesce(v_erro, 'sem erro') || ')');
end $$;
select dblink_disconnect('a'); select dblink_disconnect('b');

select teste.confere((select estoque_atual from public.produtos where id = '40000000-0000-0000-0000-000000000001') = 0, 'estoque termina em zero');
select teste.confere((select count(*) from public.movimentos_estoque where origem = 'balcao') = 1, 'uma saída registrada');

-- Com a trava desligada, saída maior que o saldo continua permitida (comportamento antigo).
update public.configuracoes set valor = 'false'::jsonb where chave = 'bloquear_estoque_negativo';
insert into public.movimentos_estoque (produto_id, quantidade, origem) values ('40000000-0000-0000-0000-000000000001', -2, 'balcao');
select teste.confere((select estoque_atual from public.produtos where id = '40000000-0000-0000-0000-000000000001') = -2, 'sem trava, saldo pode ficar negativo');
