-- Item 15: reajuste de preço tudo ou nada, uma vez por operação.
\ir _base.sql
insert into public.produtos (id, descricao, preco_venda, preco_balcao) values
  ('40000000-0000-0000-0000-000000000002', 'Óleo', 50, 55),
  ('40000000-0000-0000-0000-000000000003', 'Peça inativa', 10, null);
update public.produtos set ativo = false where id = '40000000-0000-0000-0000-000000000003';
select teste.como('dono@teste');
select teste.confere(public.reajustar_precos('50000000-0000-0000-0000-000000000001', 10) = 2, 'duas peças ativas reajustadas');
do $$ begin
  perform public.reajustar_precos('50000000-0000-0000-0000-000000000001', 10);
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'Esse reajuste já foi aplicado%', 'repetir a mesma operação é recusado');
end $$;
reset role;
select teste.confere((select preco_venda from public.produtos where descricao = 'Pastilha de freio') = 110, '100 vira 110 (não 121)');
select teste.confere((select preco_balcao from public.produtos where descricao = 'Óleo') = 60.5, 'balcão 55 vira 60,50');
select teste.confere((select preco_venda from public.produtos where descricao = 'Peça inativa') = 10, 'inativa não muda');
select teste.confere((select jsonb_array_length(precos_anteriores) from public.reajustes_preco) = 2, 'preços anteriores guardados');
-- Falha no meio (uma peça estoura o limite do preço): nenhuma peça muda e a operação não fica registrada.
insert into public.produtos (descricao, preco_venda) values ('Peça cara', 9999999999.99);
select teste.como('dono@teste');
do $$ begin
  perform public.reajustar_precos('50000000-0000-0000-0000-000000000002', 200);
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm not like 'passou', 'reajuste com erro é recusado (' || sqlerrm || ')');
end $$;
reset role;
select teste.confere((select preco_venda from public.produtos where descricao = 'Pastilha de freio') = 110, 'nada mudou depois da falha');
select teste.confere((select count(*) from public.reajustes_preco) = 1, 'operação com falha não fica registrada');
-- Atendente não reajusta.
select teste.como('atendente@teste');
do $$ begin
  perform public.reajustar_precos(gen_random_uuid(), 5);
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm = 'Só o dono reajusta preços.', 'atendente recusado');
end $$;
