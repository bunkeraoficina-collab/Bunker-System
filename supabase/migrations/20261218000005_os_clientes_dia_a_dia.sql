-- Grupo 1 do catálogo do OficinaSystem: OS, quadro, clientes e motos.
-- Sem tabela nova (as tabelas já têm RLS e o gatilho registrar_alteracao); só colunas.

-- Clientes: inativar em vez de apagar e campos de marketing.
alter table public.clientes
  add column ativo boolean not null default true,
  add column como_conheceu text,
  add column indicado_por text;
create index clientes_ativo_idx on public.clientes (ativo);

-- OS: km de saída e observação interna (a "observacoes" continua sendo a que sai na impressão).
alter table public.ordens_servico
  add column km_saida integer check (km_saida is null or km_saida >= 0),
  add column observacao_interna text;

-- O km da moto passa a considerar também o km de saída.
create or replace function public.atualizar_km_da_moto()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_km integer := greatest(coalesce(new.km_entrada, 0), coalesce(new.km_saida, 0));
begin
  if v_km > 0 then
    update public.motos
       set km_atual = v_km
     where id = new.moto_id and (km_atual is null or km_atual < v_km);
  end if;
  return null;
end;
$$;
drop trigger if exists ordens_servico_km on public.ordens_servico;
create trigger ordens_servico_km after insert or update of km_entrada, km_saida on public.ordens_servico
  for each row execute function public.atualizar_km_da_moto();
revoke execute on function public.atualizar_km_da_moto() from anon, authenticated, public;
