-- Grupo 2 do catálogo do OficinaSystem: peças, serviços e estoque. Só colunas e regras (sem tabela nova).

alter table public.produtos
  add column preco_balcao numeric(12, 2) check (preco_balcao is null or preco_balcao >= 0), -- vazio = usa o preço de venda
  add column localizacao text,          -- prateleira / gaveta
  add column codigos_similares text,    -- outros códigos da mesma peça
  add column aplicacao_motos text;      -- modelos de moto que usam a peça

alter table public.servicos
  add column terceiro boolean not null default false, -- feito por parceiro fora da oficina
  add column vida_util_km integer check (vida_util_km is null or vida_util_km > 0),
  add column vida_util_meses integer check (vida_util_meses is null or vida_util_meses > 0),
  add column modelo_moto text;

-- Devolução como tipo de movimento de estoque.
alter table public.movimentos_estoque drop constraint if exists movimentos_estoque_origem_check;
alter table public.movimentos_estoque
  add constraint movimentos_estoque_origem_check check (origem in ('os', 'compra', 'ajuste', 'balcao', 'devolucao'));

-- Venda com estoque negativo: liga/desliga em Configurações (padrão: permite, como já era).
insert into public.configuracoes (chave, valor, descricao) values
  ('bloquear_estoque_negativo', 'false'::jsonb, 'Impede saída de peça maior que o saldo em estoque')
on conflict (chave) do nothing;

create or replace function public.aplicar_movimento_estoque()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_saldo numeric;
begin
  if tg_op = 'INSERT' then
    if new.quantidade < 0
       and coalesce((select valor = 'true'::jsonb from public.configuracoes where chave = 'bloquear_estoque_negativo'), false) then
      select estoque_atual into v_saldo from public.produtos where id = new.produto_id;
      if coalesce(v_saldo, 0) + new.quantidade < 0 then
        raise exception 'Estoque insuficiente para essa saída.' using errcode = 'P0001';
      end if;
    end if;
    update public.produtos set estoque_atual = estoque_atual + new.quantidade where id = new.produto_id;
    return new;
  else
    update public.produtos set estoque_atual = estoque_atual - old.quantidade where id = old.produto_id;
    return old;
  end if;
end;
$$;

-- Mecânico também não mexe no preço de balcão.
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
