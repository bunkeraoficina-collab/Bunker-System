-- Caixa fechado não muda mais (teste de invasão de 18/12/2026).
-- Antes o atendente podia, pela API, reabrir um caixa fechado ou mudar o saldo inicial
-- e o valor contado. Agora só o dono mexe num caixa já fechado, e o saldo inicial
-- só o dono altera. Fechar o caixa aberto continua igual para dono e atendente.

create or replace function public.travar_caixa_fechado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.perfil_atual() = 'dono' then
    return new;
  end if;
  if old.fechado_em is not null then
    raise exception 'Caixa fechado só o dono altera.' using errcode = '42501';
  end if;
  if new.saldo_inicial is distinct from old.saldo_inicial
     or new.aberto_em is distinct from old.aberto_em
     or new.aberto_por is distinct from old.aberto_por then
    raise exception 'Só o dono altera a abertura do caixa.' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.travar_caixa_fechado() from anon, authenticated, public;

drop trigger if exists travar_caixa_fechado on public.caixas;
create trigger travar_caixa_fechado before update on public.caixas
  for each row execute function public.travar_caixa_fechado();
