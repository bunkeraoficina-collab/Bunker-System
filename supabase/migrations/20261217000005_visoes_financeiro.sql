-- Fase 2: visões para o dashboard financeiro (respeitam o RLS de quem consulta).

-- Saldo de cada conta: saldo inicial + tudo que foi pago/recebido nela.
create view public.saldo_contas with (security_invoker = true) as
select c.id, c.nome, c.tipo, c.ativo,
       c.saldo_inicial + coalesce(sum(case when l.tipo = 'entrada' then l.valor else -l.valor end) filter (where l.pago_em is not null), 0) as saldo
  from public.contas c
  left join public.lancamentos l on l.conta_id = c.id
 group by c.id;

-- Total pago/recebido por mês e tipo (pela data do pagamento).
create view public.resumo_mensal with (security_invoker = true) as
select date_trunc('month', pago_em)::date as mes, tipo, sum(valor) as total, count(*) as quantidade
  from public.lancamentos
 where pago_em is not null
 group by 1, 2;

