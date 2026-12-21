-- Frente D (1/3): recebíveis da maquininha por operadora e bandeira, com prazo e taxa.
--
-- Cada recebimento em cartão (lançamento de entrada pago, débito ou crédito) gera o que a
-- operadora deve repassar: uma linha por parcela, com data prevista (dia útil), valor bruto,
-- taxa e líquido. As taxas e os prazos vêm da máquina (maquinas_cartao, da frente B); a taxa
-- total é a que já ficou gravada no lançamento (taxa_cartao), só dividida entre as parcelas.
-- Nada aqui muda saldo de conta: é controle do que ainda vai cair. Quem marca como recebido é
-- o dono (à mão) ou a conciliação bancária (migração 0401).

-- ---------------------------------------------------------------------------
-- Máquina: operadora (Cielo, Stone, Rede...) e se o parcelado cai tudo de uma vez (antecipação).
alter table public.maquinas_cartao
  add column if not exists operadora text check (operadora is null or length(trim(operadora)) between 1 and 60),
  add column if not exists parcelado_antecipado boolean not null default false;

-- Bandeira do cartão (Visa, Master, Elo...). Opcional; serve para agrupar a previsão.
alter table public.lancamentos
  add column if not exists bandeira text check (bandeira is null or length(trim(bandeira)) between 1 and 30);

-- ---------------------------------------------------------------------------
create table if not exists public.recebiveis_cartao (
  id uuid primary key default gen_random_uuid(),
  lancamento_id uuid not null references public.lancamentos (id) on delete cascade,
  maquina_id uuid references public.maquinas_cartao (id) on delete set null,
  conta_id uuid references public.contas (id) on delete set null,
  forma public.forma_pagamento not null check (forma in ('debito', 'credito')),
  bandeira text,
  parcela integer not null default 1 check (parcela >= 1),
  parcelas integer not null default 1 check (parcelas >= 1 and parcela <= parcelas),
  venda_em date not null,
  previsto_para date not null,
  valor_bruto numeric(12, 2) not null check (valor_bruto > 0),
  taxa numeric(12, 2) not null default 0 check (taxa >= 0),
  valor_liquido numeric(12, 2) not null,
  situacao text not null default 'previsto' check (situacao in ('previsto', 'liquidado', 'cancelado')),
  liquidado_em date,
  liquidado_por uuid references public.usuarios (id) on delete set null,
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (lancamento_id, parcela),
  check (valor_liquido = valor_bruto - taxa),
  check ((situacao = 'liquidado') = (liquidado_em is not null))
);
create index if not exists recebiveis_cartao_previsto_idx on public.recebiveis_cartao (previsto_para) where situacao = 'previsto';
create index if not exists recebiveis_cartao_maquina_idx on public.recebiveis_cartao (maquina_id, previsto_para);

drop trigger if exists recebiveis_cartao_atualizado_em on public.recebiveis_cartao;
create trigger recebiveis_cartao_atualizado_em before update on public.recebiveis_cartao
  for each row execute function public.tocar_atualizado_em();
drop trigger if exists recebiveis_cartao_historico on public.recebiveis_cartao;
create trigger recebiveis_cartao_historico after insert or update or delete on public.recebiveis_cartao
  for each row execute function public.registrar_alteracao();

alter table public.recebiveis_cartao enable row level security;
drop policy if exists "dono ve recebiveis" on public.recebiveis_cartao;
create policy "dono ve recebiveis" on public.recebiveis_cartao for select to authenticated using (public.eh_dono());
-- Sem política de escrita: só os gatilhos e as funções abaixo gravam.

-- ---------------------------------------------------------------------------
-- Próximo dia útil (sábado e domingo passam para segunda; feriados não são considerados).
create or replace function public.dia_util(p_dia date)
returns date language sql immutable set search_path = ''
as $$
  select case extract(isodow from p_dia)::int when 6 then p_dia + 2 when 7 then p_dia + 1 else p_dia end
$$;

-- Divide um valor em n partes em centavos exatos; a primeira leva a sobra (100 em 3 = 33,34 + 33,33 + 33,33).
create or replace function public.parte_da_divisao(p_total numeric, p_n integer, p_i integer)
returns numeric language sql immutable set search_path = ''
as $$
  select (floor(round(p_total * 100) / p_n) + case when p_i = 1 then round(p_total * 100)::bigint % p_n else 0 end) / 100.0
$$;

-- Gera (ou refaz) os recebíveis de um lançamento. Se algum já foi recebido, não mexe em nada.
create or replace function public.recalcular_recebiveis(p_lancamento uuid)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  l public.lancamentos;
  m public.maquinas_cartao;
  v_n integer;
  v_dias integer;
  v_i integer;
  v_bruto numeric(12, 2);
  v_taxa numeric(12, 2);
  v_estornado boolean;
begin
  select * into l from public.lancamentos where id = p_lancamento;
  if not found then return 0; end if;
  if exists (select 1 from public.recebiveis_cartao where lancamento_id = p_lancamento and situacao = 'liquidado') then
    return 0;
  end if;
  delete from public.recebiveis_cartao where lancamento_id = p_lancamento;
  if l.tipo <> 'entrada' or l.forma is null or l.forma not in ('debito', 'credito') or l.pago_em is null
     or l.estorno_de is not null or l.valor <= 0 then
    return 0;
  end if;
  select * into m from public.maquinas_cartao where id = l.maquina_id;
  v_estornado := exists (select 1 from public.lancamentos e where e.estorno_de = l.id);

  if l.forma = 'debito' then
    v_n := 1;
    v_dias := coalesce(m.dias_debito, 1);
  else
    v_n := greatest(coalesce(l.parcelas, 1), 1);
    v_dias := coalesce(m.dias_credito, 30);
    if v_n > 1 and coalesce(m.parcelado_antecipado, false) then v_n := 1; end if;
  end if;

  for v_i in 1..v_n loop
    v_bruto := public.parte_da_divisao(l.valor, v_n, v_i);
    v_taxa := least(public.parte_da_divisao(coalesce(l.taxa_cartao, 0), v_n, v_i), v_bruto);
    insert into public.recebiveis_cartao (lancamento_id, maquina_id, conta_id, forma, bandeira, parcela, parcelas,
                                          venda_em, previsto_para, valor_bruto, taxa, valor_liquido, situacao, observacao)
    values (l.id, l.maquina_id, coalesce(m.conta_id, l.conta_id), l.forma, l.bandeira, v_i, v_n, l.pago_em,
            public.dia_util(l.pago_em + v_dias + 30 * (v_i - 1)), v_bruto, v_taxa, v_bruto - v_taxa,
            case when v_estornado then 'cancelado' else 'previsto' end,
            case when v_estornado then 'Recebimento estornado' end);
  end loop;
  return v_n;
end;
$$;
revoke all on function public.recalcular_recebiveis(uuid) from public, anon, authenticated;

-- Gatilho: qualquer mudança no que importa (valor, taxa, máquina, forma, parcelas, data, bandeira)
-- refaz os recebíveis ainda não recebidos. Estorno cancela os que estavam previstos.
create or replace function public.recebiveis_do_lancamento()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.estorno_de is not null then
    update public.recebiveis_cartao set situacao = 'cancelado', observacao = 'Recebimento estornado'
     where lancamento_id = new.estorno_de and situacao = 'previsto';
    return new;
  end if;
  if new.tipo = 'entrada' and (new.forma in ('debito', 'credito') or (tg_op = 'UPDATE' and old.forma in ('debito', 'credito'))) then
    perform public.recalcular_recebiveis(new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists lancamentos_recebiveis on public.lancamentos;
create trigger lancamentos_recebiveis
  after insert or update of valor, taxa_cartao, maquina_id, forma, parcelas, pago_em, bandeira, conta_id on public.lancamentos
  for each row execute function public.recebiveis_do_lancamento();

-- Estorno apagado (desfeito): os recebíveis cancelados voltam a ser previstos.
create or replace function public.recebiveis_estorno_apagado()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.estorno_de is not null then
    perform public.recalcular_recebiveis(old.estorno_de);
  end if;
  return old;
end;
$$;
drop trigger if exists lancamentos_recebiveis_estorno on public.lancamentos;
create trigger lancamentos_recebiveis_estorno after delete on public.lancamentos
  for each row execute function public.recebiveis_estorno_apagado();

-- ---------------------------------------------------------------------------
-- Ações do dono: marcar como recebido (com a data em que caiu) ou voltar para previsto.
create or replace function public.liquidar_recebiveis(p_ids uuid[], p_data date default null)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_n integer;
begin
  if not public.eh_dono() then raise exception 'Só o dono marca recebíveis.' using errcode = '42501'; end if;
  update public.recebiveis_cartao
     set situacao = 'liquidado',
         liquidado_em = coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date),
         liquidado_por = auth.uid()
   where id = any (p_ids) and situacao = 'previsto';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.liquidar_recebiveis(uuid[], date) from anon, public;
grant execute on function public.liquidar_recebiveis(uuid[], date) to authenticated;

create or replace function public.reabrir_recebivel(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.eh_dono() then raise exception 'Só o dono marca recebíveis.' using errcode = '42501'; end if;
  update public.recebiveis_cartao set situacao = 'previsto', liquidado_em = null, liquidado_por = null
   where id = p_id and situacao = 'liquidado';
  if not found then raise exception 'Esse recebível não está marcado como recebido.'; end if;
end;
$$;
revoke execute on function public.reabrir_recebivel(uuid) from anon, public;
grant execute on function public.reabrir_recebivel(uuid) to authenticated;

-- Bandeira informada no recebimento (dono e atendente, só em lançamento de cartão).
create or replace function public.definir_bandeira(p_lancamento uuid, p_bandeira text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.eh_balcao() then raise exception 'Só dono e atendente.' using errcode = '42501'; end if;
  update public.lancamentos set bandeira = nullif(trim(p_bandeira), '')
   where id = p_lancamento and tipo = 'entrada' and forma in ('debito', 'credito');
  if not found then raise exception 'Bandeira só vale para recebimento em cartão.'; end if;
end;
$$;
revoke execute on function public.definir_bandeira(uuid, text) from anon, public;
grant execute on function public.definir_bandeira(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Recebimentos em cartão que já existiam: gera os recebíveis. O que já devia ter caído
-- antes de hoje fica como recebido (anterior ao controle), para não encher a tela de atrasos.
do $$
declare
  r record;
begin
  for r in select id from public.lancamentos
            where tipo = 'entrada' and forma in ('debito', 'credito') and pago_em is not null and estorno_de is null
              and not exists (select 1 from public.recebiveis_cartao c where c.lancamento_id = lancamentos.id)
  loop
    perform public.recalcular_recebiveis(r.id);
  end loop;
  update public.recebiveis_cartao
     set situacao = 'liquidado', liquidado_em = previsto_para, observacao = 'Considerado recebido (anterior ao controle de recebíveis)'
   where situacao = 'previsto' and previsto_para < (now() at time zone 'America/Sao_Paulo')::date;
end $$;
