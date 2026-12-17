-- Bunker System — Dinheiro: contas, categorias, fornecedores, lançamentos, fixos e caixa do dia.
-- Todo dinheiro que entra ou sai é um lançamento. Recebimento de OS = lançamento de entrada ligado à OS.

create type public.forma_pagamento as enum ('dinheiro', 'pix', 'debito', 'credito', 'boleto', 'transferencia', 'outro');

-- Perfil helper: atendente ou dono (quem mexe no caixa).
create or replace function public.eh_balcao()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(public.perfil_atual() in ('dono', 'atendente'), false) $$;
revoke execute on function public.eh_balcao() from anon, public;
grant execute on function public.eh_balcao() to authenticated;

-- ---------------------------------------------------------------------------
create table public.contas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  tipo text not null check (tipo in ('caixa', 'banco', 'maquininha', 'outro')),
  formas public.forma_pagamento[] not null default '{}',
  saldo_inicial numeric(12, 2) not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
insert into public.contas (nome, tipo, formas) values
  ('Caixa físico', 'caixa', '{dinheiro}'),
  ('Conta bancária', 'banco', '{pix,boleto,transferencia}'),
  ('Maquininha', 'maquininha', '{debito,credito}');

create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null check (tipo in ('entrada', 'saida')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (tipo, nome)
);
insert into public.categorias (tipo, nome) values
  ('entrada', 'Serviços (OS)'),
  ('entrada', 'Venda de peças no balcão'),
  ('entrada', 'Outras entradas'),
  ('saida', 'Compra de peças'),
  ('saida', 'Aluguel'),
  ('saida', 'Salários'),
  ('saida', 'Comissões'),
  ('saida', 'Energia, água e internet'),
  ('saida', 'Impostos e taxas'),
  ('saida', 'Ferramentas e equipamentos'),
  ('saida', 'Taxas de cartão'),
  ('saida', 'Retirada dos sócios'),
  ('saida', 'Outras saídas');

create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  cnpj text,
  telefone text,
  email text,
  contato text,
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Caixa do dia (gaveta de dinheiro)
create table public.caixas (
  id uuid primary key default gen_random_uuid(),
  aberto_em timestamptz not null default now(),
  aberto_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  saldo_inicial numeric(12, 2) not null default 0 check (saldo_inicial >= 0),
  fechado_em timestamptz,
  fechado_por uuid references public.usuarios (id) on delete set null,
  saldo_contado numeric(12, 2),
  observacoes text,
  atualizado_em timestamptz not null default now()
);
-- Só um caixa aberto por vez.
create unique index caixas_um_aberto_idx on public.caixas ((true)) where fechado_em is null;

-- ---------------------------------------------------------------------------
create table public.lancamentos_fixos (
  id uuid primary key default gen_random_uuid(),
  descricao text not null,
  tipo text not null check (tipo in ('entrada', 'saida')),
  categoria_id uuid references public.categorias (id) on delete set null,
  conta_id uuid references public.contas (id) on delete set null,
  fornecedor_id uuid references public.fornecedores (id) on delete set null,
  valor numeric(12, 2) not null check (valor > 0),
  dia_vencimento integer not null check (dia_vencimento between 1 and 31),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.lancamentos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('entrada', 'saida')),
  descricao text not null check (length(trim(descricao)) > 0),
  valor numeric(12, 2) not null check (valor > 0),
  categoria_id uuid references public.categorias (id) on delete set null,
  conta_id uuid references public.contas (id) on delete set null,
  forma public.forma_pagamento,
  vencimento date not null default (now() at time zone 'America/Sao_Paulo')::date,
  pago_em date,
  os_id uuid references public.ordens_servico (id) on delete restrict,
  cliente_id uuid references public.clientes (id) on delete set null,
  fornecedor_id uuid references public.fornecedores (id) on delete set null,
  caixa_id uuid references public.caixas (id) on delete set null,
  fixo_id uuid references public.lancamentos_fixos (id) on delete set null,
  competencia date, -- mês de referência de um lançamento fixo (1º dia do mês)
  parcela integer,
  parcelas integer,
  observacoes text,
  origem text not null default 'manual' check (origem in ('manual', 'os', 'caixa', 'fixo', 'importacao', 'compra', 'balcao')),
  criado_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index lancamentos_vencimento_idx on public.lancamentos (vencimento);
create index lancamentos_pago_idx on public.lancamentos (pago_em);
create index lancamentos_os_idx on public.lancamentos (os_id);
create index lancamentos_caixa_idx on public.lancamentos (caixa_id);
create unique index lancamentos_fixo_mes_idx on public.lancamentos (fixo_id, competencia) where fixo_id is not null;

-- Lançamento no caixa precisa de caixa aberto.
create or replace function public.conferir_caixa_aberto()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.caixa_id is not null and tg_op = 'INSERT' and exists (
    select 1 from public.caixas c where c.id = new.caixa_id and c.fechado_em is not null
  ) then
    raise exception 'Esse caixa já foi fechado.';
  end if;
  return new;
end;
$$;
create trigger lancamentos_caixa_aberto before insert on public.lancamentos
  for each row execute function public.conferir_caixa_aberto();

-- Gera os lançamentos fixos de um mês (pode rodar quantas vezes quiser: não duplica).
create or replace function public.gerar_lancamentos_fixos(p_mes date)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_inicio date := date_trunc('month', p_mes)::date;
  v_ultimo integer := extract(day from (date_trunc('month', p_mes) + interval '1 month - 1 day'))::integer;
  v_qtd integer;
begin
  if not public.eh_dono() then
    raise exception 'Só o dono gera lançamentos fixos.';
  end if;
  insert into public.lancamentos
    (tipo, descricao, valor, categoria_id, conta_id, fornecedor_id, vencimento, fixo_id, competencia, origem)
  select f.tipo, f.descricao, f.valor, f.categoria_id, f.conta_id, f.fornecedor_id,
         v_inicio + (least(f.dia_vencimento, v_ultimo) - 1), f.id, v_inicio, 'fixo'
    from public.lancamentos_fixos f
   where f.ativo
  on conflict (fixo_id, competencia) where fixo_id is not null do nothing;
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;
revoke execute on function public.gerar_lancamentos_fixos(date) from anon, public;
grant execute on function public.gerar_lancamentos_fixos(date) to authenticated;

-- Quanto já foi recebido de cada OS.
create or replace view public.os_recebido with (security_invoker = true) as
select o.id as os_id,
       coalesce(sum(l.valor) filter (where l.tipo = 'entrada' and l.pago_em is not null), 0)::numeric(12, 2) as recebido
  from public.ordens_servico o
  left join public.lancamentos l on l.os_id = o.id
 group by o.id;

-- ---------------------------------------------------------------------------
-- atualizado_em, histórico e regras de acesso
do $$
declare
  t text;
begin
  foreach t in array array['contas', 'categorias', 'fornecedores', 'caixas', 'lancamentos_fixos', 'lancamentos'] loop
    execute format(
      'create trigger %1$s_atualizado_em before update on public.%1$I
         for each row execute function public.tocar_atualizado_em()', t);
    execute format(
      'create trigger %1$s_historico after insert or update or delete on public.%1$I
         for each row execute function public.registrar_alteracao()', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- Contas e categorias: toda a equipe lê (para escolher no recebimento); só o dono altera.
create policy "equipe ve contas" on public.contas for select to authenticated using (public.eh_usuario_ativo());
create policy "dono gerencia contas" on public.contas for all to authenticated using (public.eh_dono()) with check (public.eh_dono());
create policy "equipe ve categorias" on public.categorias for select to authenticated using (public.eh_usuario_ativo());
create policy "dono gerencia categorias" on public.categorias for all to authenticated using (public.eh_dono()) with check (public.eh_dono());

-- Fornecedores: equipe vê e cadastra; só o dono apaga.
create policy "equipe ve fornecedores" on public.fornecedores for select to authenticated using (public.eh_usuario_ativo());
create policy "equipe cria fornecedores" on public.fornecedores for insert to authenticated with check (public.eh_usuario_ativo());
create policy "equipe altera fornecedores" on public.fornecedores for update to authenticated using (public.eh_usuario_ativo()) with check (public.eh_usuario_ativo());
create policy "dono apaga fornecedores" on public.fornecedores for delete to authenticated using (public.eh_dono());

-- Caixa: dono e atendente.
create policy "balcao ve caixas" on public.caixas for select to authenticated using (public.eh_balcao());
create policy "balcao abre caixa" on public.caixas for insert to authenticated with check (public.eh_balcao());
create policy "balcao fecha caixa" on public.caixas for update to authenticated using (public.eh_balcao()) with check (public.eh_balcao());

-- Fixos: só o dono.
create policy "dono gerencia fixos" on public.lancamentos_fixos for all to authenticated using (public.eh_dono()) with check (public.eh_dono());

-- Lançamentos: o dono vê e faz tudo. O atendente só vê e lança o que é de OS ou do caixa do dia.
create policy "dono gerencia lancamentos" on public.lancamentos for all to authenticated
  using (public.eh_dono()) with check (public.eh_dono());
create policy "atendente ve lancamentos do balcao" on public.lancamentos for select to authenticated
  using (public.perfil_atual() = 'atendente' and (os_id is not null or caixa_id is not null));
create policy "atendente lanca no balcao" on public.lancamentos for insert to authenticated
  with check (public.perfil_atual() = 'atendente' and (os_id is not null or caixa_id is not null));
-- Mecânico vê só se a OS já foi paga (pela view os_recebido não; pela OS sim): sem acesso a lançamentos.
