-- Frente D, migração 20261221000400: recebíveis da maquininha (prazo, taxa, parcelas, estorno).
\ir _base.sql
create function teste.nova_os(p_total numeric) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  insert into public.ordens_servico (cliente_id, moto_id) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001') returning id into v;
  insert into public.itens_os (os_id, tipo, descricao, valor_unitario) values (v, 'servico', 'Serviço teste', p_total);
  return v;
end $$;
grant execute on function teste.nova_os(numeric) to authenticated;
insert into public.maquinas_cartao (id, nome, operadora, taxa_debito, taxa_credito, taxa_parcelado, dias_debito, dias_credito)
values ('50000000-0000-0000-0000-000000000001', 'Stone balcão', 'Stone', 1.5, 3, 4, 1, 30);

select teste.confere(public.dia_util('2026-12-19') = '2026-12-21', 'sábado passa para segunda');
select teste.confere(public.dia_util('2026-12-20') = '2026-12-21', 'domingo passa para segunda');
select teste.confere(public.dia_util('2026-12-22') = '2026-12-22', 'terça fica');

select teste.como('atendente@teste');
do $$
declare v_os uuid; r jsonb; v_l uuid; x record;
begin
  -- Débito de R$ 200 com taxa 1,5% = R$ 3: um recebível de R$ 197 no dia útil seguinte.
  v_os := teste.nova_os(200);
  r := public.receber_os(v_os, gen_random_uuid(), 'debito', 200, 0, 0, null, '50000000-0000-0000-0000-000000000001');
  v_l := (r->>'id')::uuid;
  perform public.definir_bandeira(v_l, 'Visa');
  perform set_config('teste.debito', v_l::text, false);
  -- Crédito de R$ 100 em 3x com taxa 4% = R$ 4.
  v_os := teste.nova_os(100);
  r := public.receber_os(v_os, gen_random_uuid(), 'credito', 100, 0, 0, null, '50000000-0000-0000-0000-000000000001', 3);
  perform set_config('teste.credito', (r->>'id'), false);
  -- Pix não gera recebível.
  v_os := teste.nova_os(50);
  r := public.receber_os(v_os, gen_random_uuid(), 'pix', 50);
end $$;
-- Atendente não vê recebíveis (financeiro é do dono).
select teste.confere((select count(*) from public.recebiveis_cartao) = 0, 'atendente não enxerga recebíveis');
select teste.como('dono@teste');
select teste.confere((select count(*) from public.recebiveis_cartao) = 4, 'dono vê 4 recebíveis (1 débito + 3 parcelas; Pix não entra)');
select teste.confere((select valor_bruto = 200 and taxa = 3 and valor_liquido = 197 and bandeira = 'Visa'
                        and previsto_para = public.dia_util(venda_em + 1)
                        from public.recebiveis_cartao where lancamento_id = current_setting('teste.debito')::uuid),
                     'débito: bruto 200, taxa 3, líquido 197, bandeira Visa, cai no dia útil seguinte');
select teste.confere((select array_agg(valor_bruto order by parcela) = '{33.34,33.33,33.33}'
                         and array_agg(taxa order by parcela) = '{1.34,1.33,1.33}'
                         and sum(valor_liquido) = 96
                        from public.recebiveis_cartao where lancamento_id = current_setting('teste.credito')::uuid),
                     'crédito 3x: parcelas em centavos exatos e taxa total igual à do lançamento');
select teste.confere((select bool_and(previsto_para = public.dia_util(venda_em + 30 * parcela)) from public.recebiveis_cartao
                        where lancamento_id = current_setting('teste.credito')::uuid),
                     'crédito 3x: parcelas a cada 30 dias');

-- Escrita direta é barrada (só funções).
do $$ begin
  update public.recebiveis_cartao set valor_liquido = 0 where true;
  perform teste.confere(not found, 'dono não altera recebível direto pela API');
end $$;

-- Máquina com parcelado antecipado: cai tudo de uma vez.
reset role;
update public.maquinas_cartao set parcelado_antecipado = true;
update public.lancamentos set parcelas = 3 where id = current_setting('teste.credito')::uuid; -- dispara o recálculo
select teste.confere((select count(*) = 1 and sum(valor_liquido) = 96 from public.recebiveis_cartao
                       where lancamento_id = current_setting('teste.credito')::uuid), 'antecipado: uma linha só');
update public.maquinas_cartao set parcelado_antecipado = false;
update public.lancamentos set parcelas = 3 where id = current_setting('teste.credito')::uuid;

-- Liquidar e reabrir.
select teste.como('dono@teste');
select teste.confere(public.liquidar_recebiveis(array(select id from public.recebiveis_cartao where lancamento_id = current_setting('teste.debito')::uuid), '2026-12-22') = 1,
                     'dono marca o débito como recebido');
select teste.confere(public.liquidar_recebiveis(array(select id from public.recebiveis_cartao where lancamento_id = current_setting('teste.debito')::uuid)) = 0,
                     'marcar de novo não faz nada');
-- Mudança no lançamento depois de recebido não apaga o recebível.
reset role;
update public.lancamentos set bandeira = 'Master' where id = current_setting('teste.debito')::uuid;
select teste.confere((select situacao = 'liquidado' and bandeira = 'Visa' from public.recebiveis_cartao
                       where lancamento_id = current_setting('teste.debito')::uuid), 'recebível já recebido não é refeito');

-- Estorno do crédito: parcelas previstas viram canceladas; estorno do débito (já recebido) não mexe.
select teste.como('dono@teste');
select public.estornar_recebimento(current_setting('teste.credito')::uuid, 'Cliente desistiu');
select teste.confere((select bool_and(situacao = 'cancelado') from public.recebiveis_cartao
                       where lancamento_id = current_setting('teste.credito')::uuid), 'estorno cancela as parcelas previstas');
-- Atendente e mecânico não liquidam.
select teste.como('atendente@teste');
do $$ begin
  perform public.liquidar_recebiveis('{}'::uuid[]);
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like 'Só o dono%', 'atendente não marca recebível');
end $$;
