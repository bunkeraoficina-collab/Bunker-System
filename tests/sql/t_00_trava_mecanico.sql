-- Trava do mecânico: dono e atendente alteram peça e OS; mecânico não mexe em preço nem desconto.
\ir _base.sql
select teste.como('dono@teste');
update public.produtos set preco_venda = 120 where id = '40000000-0000-0000-0000-000000000001';
update public.ordens_servico set situacao = 'em_execucao' where id = '30000000-0000-0000-0000-000000000001';
reset role;
select teste.confere((select preco_venda from public.produtos) = 120, 'dono altera preço da peça');
select teste.confere((select situacao::text from public.ordens_servico) = 'em_execucao', 'dono muda a situação da OS');
select teste.como('mecanico@teste');
update public.ordens_servico set situacao = 'pronta' where id = '30000000-0000-0000-0000-000000000001';
do $$ begin
  begin
    update public.produtos set preco_venda = 1 where id = '40000000-0000-0000-0000-000000000001';
    raise exception 'passou';
  exception when others then
    perform teste.confere(sqlerrm like 'Mecânico não altera%', 'mecânico não altera preço (' || sqlerrm || ')');
  end;
end $$;
reset role;
select teste.confere((select situacao::text from public.ordens_servico) = 'pronta', 'mecânico muda a situação da OS');
-- Sem usuário (SQL Editor / servidor): também passa.
select set_config('request.jwt.claim.sub', '', false);
update public.produtos set preco_venda = 130;
select teste.confere((select preco_venda from public.produtos) = 130, 'sem usuário logado altera');
