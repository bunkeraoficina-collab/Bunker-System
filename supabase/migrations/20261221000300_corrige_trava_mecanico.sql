-- URGENTE (achado em 21/12/2026): a trava do mecânico comparava o perfil (enum) com texto vazio.
-- coalesce(perfil_atual(), '') faz o Postgres converter '' para o enum "perfil", o que dá erro
-- ("invalid input value for enum perfil") em TODA alteração de peça e de OS, para qualquer usuário:
-- mudar situação da OS, salvar OS, movimento de estoque, venda no balcão, recebimento de compra...
-- Correção: comparar como texto. A regra continua a mesma.
create or replace function public.travar_campos_do_mecanico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 or coalesce(public.perfil_atual()::text, '') <> 'mecanico' then
    return new;
  end if;

  if tg_table_name = 'produtos' then
    if new.custo is distinct from old.custo
       or new.preco_venda is distinct from old.preco_venda
       or new.preco_balcao is distinct from old.preco_balcao
       or new.estoque_atual is distinct from old.estoque_atual then
      raise exception 'Mecânico não altera custo, preço ou estoque.' using errcode = '42501';
    end if;
  elsif tg_table_name = 'ordens_servico' then
    if new.desconto is distinct from old.desconto
       or new.total_bruto is distinct from old.total_bruto
       or new.total_liquido is distinct from old.total_liquido
       or new.token_publico is distinct from old.token_publico then
      raise exception 'Mecânico não altera desconto, totais nem o link do cliente.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.travar_campos_do_mecanico() from anon, authenticated, public;
