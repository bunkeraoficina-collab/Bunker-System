-- Frente A (itens 22, 23 e 24): exportação com todas as tabelas, cabeçalho em tabela vazia,
-- contagens, sem segredos e num retrato só do banco.
\i tests/sql/_base.sql

select teste.como('dono@teste');
create temp table ex as select public.exportar_dados()::jsonb as j;
reset role;

select teste.confere((select (j ->> 'versao_formato')::int = 2 from ex), 'manifesto com versão do formato');
select teste.confere((select count(*) from ex, jsonb_object_keys(j -> 'tabelas')) =
  (select count(*) from pg_tables where schemaname = 'public' and tablename <> 'usuarios'), 'todas as tabelas de public, menos usuários');
select teste.confere((select j -> 'tabelas' ? k from ex, unnest(array['caixas','agendamentos','notas_fiscais','lembretes','kits','itens_kit',
  'configuracoes','historico_alteracoes','avisos_whatsapp','importacoes_dados','maquinas_cartao','lancamentos_fixos','avaliacoes']) k
  group by 1 having true limit 1) is not false
  and not exists (select 1 from ex, unnest(array['caixas','agendamentos','notas_fiscais','lembretes','kits','itens_kit','configuracoes',
  'historico_alteracoes','avisos_whatsapp','importacoes_dados','maquinas_cartao','lancamentos_fixos','avaliacoes']) k where not (j -> 'tabelas' ? k)),
  'as 13 tabelas que faltavam estão no ZIP');
select teste.confere((select jsonb_array_length(j -> 'tabelas' -> 'agendamentos' -> 'colunas') > 0
  and (j -> 'tabelas' -> 'agendamentos' ->> 'total')::int = 0 from ex), 'tabela vazia leva as colunas');
select teste.confere((select not (j -> 'tabelas' -> 'ordens_servico' -> 'colunas' ? 'token_publico') from ex), 'sem o link secreto do cliente');
select teste.confere((select not (j -> 'tabelas' -> 'importacoes_dados' -> 'colunas' ? 'backup') from ex), 'sem a cópia interna do Desfazer');
select teste.confere((select not (j ? 'usuarios') and not (j -> 'linhas' ? 'usuarios') from ex), 'sem usuários');
select teste.confere((select bool_and(jsonb_array_length(j -> 'linhas' -> k) = (j -> 'tabelas' -> k ->> 'total')::int)
  from ex, jsonb_object_keys(j -> 'tabelas') k), 'contagem bate com as linhas em todas as tabelas');

-- 100.001 clientes: saem todos, sem repetir.
insert into public.clientes (nome) select 'Fictício ' || g from generate_series(1, 100000) g;
select teste.como('dono@teste');
create temp table ex2 as select public.exportar_dados()::jsonb as j;
reset role;
select teste.confere((select (j -> 'tabelas' -> 'clientes' ->> 'total')::int = 100001
  and jsonb_array_length(j -> 'linhas' -> 'clientes') = 100001 from ex2), '100.001 clientes exportados');
select teste.confere((select count(distinct e ->> 'id') = 100001 from ex2, jsonb_array_elements(j -> 'linhas' -> 'clientes') e), '100.001 IDs distintos');

-- 24: retrato único. A exportação começa, fica parada esperando uma tabela travada, e nesse
-- meio-tempo entra uma peça nova. A peça não pode aparecer (nem metade de uma venda).
select dblink_connect('trava', :'conexao');
select dblink_connect('exporta', :'conexao');
select dblink_exec('trava', 'begin');
select dblink_exec('trava', 'lock table public.itens_venda in access exclusive mode');
select dblink_exec('exporta', $q$set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d'$q$);
select dblink_send_query('exporta', $q$select (public.exportar_dados()::jsonb -> 'tabelas' -> 'produtos' ->> 'total')::int$q$);
select pg_sleep(0.5);
insert into public.produtos (descricao, preco_venda) values ('Peça entrou durante a exportação', 10);
select dblink_exec('trava', 'commit');
create temp table r as select * from dblink_get_result('exporta') as t(n int);
select teste.confere((select n from r) = 1, 'exportação não vê a peça que entrou no meio (retrato único)');
select dblink_disconnect('trava');
select dblink_disconnect('exporta');

-- Só o dono.
select teste.como('atendente@teste');
do $$ begin
  perform public.exportar_dados();
  raise exception 'devia recusar';
exception when others then
  perform teste.confere(sqlerrm like 'Só o dono%', 'atendente não exporta');
end $$;
reset role;
