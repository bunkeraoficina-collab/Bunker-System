-- Segurança, 2ª rodada (teste de invasão de 18/12/2026).
-- O mecânico não muda preço, custo, estoque, desconto, totais nem o link do cliente
-- direto pela API (antes só a tela escondia isso). Só vale para quem chama de fora
-- (pg_trigger_depth() = 1): os gatilhos internos do sistema continuam funcionando.

create or replace function public.travar_campos_do_mecanico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 or coalesce(public.perfil_atual(), '') <> 'mecanico' then
    return new;
  end if;

  if tg_table_name = 'produtos' then
    if new.custo is distinct from old.custo
       or new.preco_venda is distinct from old.preco_venda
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

drop trigger if exists travar_mecanico_produtos on public.produtos;
create trigger travar_mecanico_produtos before update on public.produtos
  for each row execute function public.travar_campos_do_mecanico();

drop trigger if exists travar_mecanico_os on public.ordens_servico;
create trigger travar_mecanico_os before update on public.ordens_servico
  for each row execute function public.travar_campos_do_mecanico();
