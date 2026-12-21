-- Frente D, migração 20261221000402: inventário com segunda conferência, divergências e responsável.
\ir _base.sql
-- Três peças: A sai muito, B sai pouco, C não sai. Saldos: A 10, B 5, C 3.
insert into public.produtos (id, descricao, custo, preco_venda, localizacao) values
  ('40000000-0000-0000-0000-00000000000a', 'Óleo 10W30', 20, 35, 'P1'),
  ('40000000-0000-0000-0000-00000000000b', 'Vela', 8, 15, 'P1'),
  ('40000000-0000-0000-0000-00000000000c', 'Retrovisor', 30, 60, 'P2');
insert into public.movimentos_estoque (produto_id, quantidade, origem) values
  ('40000000-0000-0000-0000-00000000000a', 20, 'compra'), ('40000000-0000-0000-0000-00000000000a', -10, 'balcao'),
  ('40000000-0000-0000-0000-00000000000b', 6, 'compra'), ('40000000-0000-0000-0000-00000000000b', -1, 'balcao'),
  ('40000000-0000-0000-0000-00000000000c', 3, 'compra');

select teste.como('mecanico@teste');
do $$ begin
  perform public.abrir_inventario('x', 'todas');
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'Só dono e atendente%', 'mecânico não abre inventário');
end $$;

select teste.como('atendente@teste');
select set_config('teste.inv', public.abrir_inventario('Alto giro dezembro', 'alto_giro', 50)::text, false);
select teste.confere((select array_agg(descricao order by ordem) = '{Óleo 10W30,Vela}' from public.itens_para_contar(current_setting('teste.inv')::uuid)),
                     'alto giro: só as peças que saíram, a de maior giro primeiro');
do $$ begin
  perform public.abrir_inventario('outro', 'todas');
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'Já existe um inventário aberto%', 'um inventário aberto por vez');
end $$;
-- Contagem cega: a atendente não lê os itens (saldo do sistema) direto.
select teste.confere((select count(*) from public.inventario_itens) = 0, 'atendente não vê saldo do sistema nos itens');

-- 1ª contagem (atendente): Óleo 10 (bate), Vela 3 (sistema 5).
reset role;
create function teste.item(p text) returns uuid language sql security definer set search_path = '' as $$
  select i.id from public.inventario_itens i join public.produtos p on p.id = i.produto_id where p.descricao = $1 and i.inventario_id = current_setting('teste.inv')::uuid
$$;
grant execute on function teste.item(text) to authenticated;
select teste.como('atendente@teste');
select teste.confere(public.contar_item(teste.item('Óleo 10W30'), 10) = 'ok', 'óleo contado e bateu');
select teste.confere(public.contar_item(teste.item('Vela'), 3) = 'conferir', 'vela deu diferença: pede conferência');
select teste.confere((select etapa from public.itens_para_contar(current_setting('teste.inv')::uuid) where descricao = 'Vela') = 'aguardando',
                     'para quem contou, a vela fica aguardando outra pessoa');
do $$ begin
  perform public.contar_item(teste.item('Vela'), 3);
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'A segunda conferência tem de ser feita por outra pessoa%', 'mesma pessoa não confere a própria contagem');
end $$;

-- Dono não conclui com conferência faltando.
select teste.como('dono@teste');
do $$ begin
  perform public.concluir_inventario(current_setting('teste.inv')::uuid, 'Inventário dezembro');
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like '1 peça(s) com diferença ainda sem a segunda conferência%', 'concluir exige a segunda conferência');
end $$;
select teste.confere((select etapa from public.itens_para_contar(current_setting('teste.inv')::uuid) where descricao = 'Vela') = 'conferir', 'para o dono, a vela aparece para conferir');

-- Venda de 1 vela entre a contagem e a conferência: sistema 4. Dono confere e acha 2.
reset role;
insert into public.movimentos_estoque (produto_id, quantidade, origem) values ('40000000-0000-0000-0000-00000000000b', -1, 'balcao');
select teste.como('dono@teste');
select teste.confere(public.contar_item(teste.item('Vela'), 2) = 'diferenca', 'conferência confirma diferença');
-- Outra venda depois da conferência e antes de concluir: sistema 3; o ajuste é a diferença (2 − 4 = −2), não "acertar para 2".
reset role;
insert into public.movimentos_estoque (produto_id, quantidade, origem) values ('40000000-0000-0000-0000-00000000000b', -1, 'balcao');
select teste.como('atendente@teste');
do $$ begin
  perform public.concluir_inventario(current_setting('teste.inv')::uuid, 'Inventário dezembro');
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'Só o dono conclui%', 'atendente não conclui (ajuste é do dono)');
end $$;
select teste.como('dono@teste');
select set_config('teste.r', public.concluir_inventario(current_setting('teste.inv')::uuid, 'Inventário dezembro')::text, false);
select teste.confere((current_setting('teste.r')::jsonb->>'ajustes')::int = 1 and (current_setting('teste.r')::jsonb->>'valor')::numeric = -16,
                     'um ajuste, valor −R$ 16 (2 velas a R$ 8)');
reset role;
select teste.confere((select estoque_atual from public.produtos where descricao = 'Vela') = 1, 'vela: 3 no sistema − 2 de diferença = 1 (a venda depois da conferência conta)');
select teste.confere((select estoque_atual from public.produtos where descricao = 'Óleo 10W30') = 10, 'óleo não mudou');
select teste.confere((select count(*) = 1 and bool_and(m.criado_por = '00000000-0000-0000-0000-00000000000d' and m.inventario_id = current_setting('teste.inv')::uuid
                                              and m.observacao like 'Inventário #%: Inventário dezembro')
                        from public.movimentos_estoque m where m.inventario_id is not null), 'ajuste registra quem ajustou, o inventário e o motivo');
select teste.confere((select contado1_por = '00000000-0000-0000-0000-00000000000a' and contado2_por = '00000000-0000-0000-0000-00000000000d'
                             and ajustado_por = '00000000-0000-0000-0000-00000000000d' and ajuste = -2
                        from public.inventario_itens where id = teste.item('Vela')), 'relatório: quem contou, quem conferiu, quem ajustou');
-- Fechado não aceita contagem nem conclusão de novo.
select teste.como('dono@teste');
do $$ begin
  perform public.contar_item(teste.item('Óleo 10W30'), 1);
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'Esse inventário já foi fechado%', 'inventário fechado não aceita contagem');
end $$;

-- Por prateleira e cancelamento.
select set_config('teste.inv2', public.abrir_inventario('Prateleira P2', 'local', null, 'p2')::text, false);
select teste.confere((select count(*) from public.itens_para_contar(current_setting('teste.inv2')::uuid)) = 1, 'por prateleira: só o retrovisor');
select public.cancelar_inventario(current_setting('teste.inv2')::uuid, 'Errei a prateleira');
select teste.confere((select situacao from public.inventarios where id = current_setting('teste.inv2')::uuid) = 'cancelado', 'cancelado sem ajustar nada');
reset role;
select teste.confere((select count(*) from public.movimentos_estoque where inventario_id is not null) = 1, 'cancelar não cria movimento');
