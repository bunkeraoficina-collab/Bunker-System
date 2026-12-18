-- Grupo 3 do catálogo do OficinaSystem: caixa e financeiro.

-- Máquinas de cartão: taxa por tipo e dias para o dinheiro cair.
create table public.maquinas_cartao (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  conta_id uuid references public.contas (id) on delete set null,
  taxa_debito numeric(5, 2) not null default 0 check (taxa_debito between 0 and 30),
  taxa_credito numeric(5, 2) not null default 0 check (taxa_credito between 0 and 30),       -- crédito à vista
  taxa_parcelado numeric(5, 2) not null default 0 check (taxa_parcelado between 0 and 30),   -- crédito parcelado
  dias_debito integer not null default 1 check (dias_debito >= 0),
  dias_credito integer not null default 30 check (dias_credito >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index maquinas_cartao_nome_idx on public.maquinas_cartao (lower(nome));

create trigger maquinas_cartao_atualizado_em before update on public.maquinas_cartao
  for each row execute function public.tocar_atualizado_em();
create trigger maquinas_cartao_historico after insert or update or delete on public.maquinas_cartao
  for each row execute function public.registrar_alteracao();

alter table public.maquinas_cartao enable row level security;
-- Dono e atendente escolhem a máquina no recebimento; só o dono cadastra e altera.
create policy "balcao ve maquinas" on public.maquinas_cartao for select to authenticated using (public.eh_balcao());
create policy "dono gerencia maquinas" on public.maquinas_cartao for all to authenticated using (public.eh_dono()) with check (public.eh_dono());

-- Recebimento: máquina usada, taxa descontada e juros/desconto dados no caixa (informativos).
alter table public.lancamentos
  add column maquina_id uuid references public.maquinas_cartao (id) on delete set null,
  add column taxa_cartao numeric(12, 2) not null default 0 check (taxa_cartao >= 0),
  add column juros numeric(12, 2) not null default 0 check (juros >= 0),
  add column desconto numeric(12, 2) not null default 0 check (desconto >= 0);
