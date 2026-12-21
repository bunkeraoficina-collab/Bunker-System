-- Frente C da auditoria de 21/12/2026: estoque, reajuste de preço, aviso no WhatsApp e notas.
-- Itens do relatório: 04 (última peça), 14 (contagem), 15 (reajuste), 19/20/21 (avisos), 18 (nota repetida).
-- Para o dono: rodar no SQL Editor do PC a cópia com begin/commit em banco/ (pasta do projeto).

-- ---------------------------------------------------------------------------
-- 04. Duas saídas disputando a última peça.
-- Antes: lia o saldo e depois atualizava (outra venda podia passar no meio).
-- Agora: a condição de saldo vai no próprio UPDATE, que trava a linha da peça.
-- A segunda venda espera a primeira terminar, relê o saldo e é recusada.
create or replace function public.aplicar_movimento_estoque()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_bloquear boolean;
begin
  if tg_op = 'INSERT' then
    v_bloquear := new.quantidade < 0
      and coalesce((select valor = 'true'::jsonb from public.configuracoes where chave = 'bloquear_estoque_negativo'), false);
    if v_bloquear then
      update public.produtos
         set estoque_atual = estoque_atual + new.quantidade
       where id = new.produto_id
         and estoque_atual + new.quantidade >= 0;
      if not found then
        raise exception 'Estoque insuficiente para essa saída.' using errcode = 'P0001';
      end if;
    else
      update public.produtos set estoque_atual = estoque_atual + new.quantidade where id = new.produto_id;
    end if;
    return new;
  else
    update public.produtos set estoque_atual = estoque_atual - old.quantidade where id = old.produto_id;
    return old;
  end if;
end;
$$;
revoke execute on function public.aplicar_movimento_estoque() from anon, authenticated, public;

-- ---------------------------------------------------------------------------
-- 14. Contagem física: o saldo é lido e ajustado dentro da mesma transação, com a linha travada.
-- Se a peça não existe ou a leitura falha, nada é gravado (antes, falha virava saldo zero e somava).
create or replace function public.ajustar_estoque_para(p_produto uuid, p_saldo numeric, p_observacao text default null)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual numeric;
  v_delta numeric;
begin
  if not public.eh_balcao() then
    raise exception 'Só dono e atendente ajustam o estoque.' using errcode = '42501';
  end if;
  if p_saldo is null or p_saldo < 0 then
    raise exception 'Informe a quantidade contada (zero ou mais).' using errcode = 'P0001';
  end if;
  select estoque_atual into v_atual from public.produtos where id = p_produto for update;
  if not found then
    raise exception 'Peça não encontrada.' using errcode = 'P0001';
  end if;
  v_delta := p_saldo - v_atual;
  if v_delta <> 0 then
    insert into public.movimentos_estoque (produto_id, quantidade, origem, observacao)
    values (p_produto, v_delta, 'ajuste', coalesce(nullif(trim(p_observacao), ''), 'Contagem'));
  end if;
  return v_delta;
end;
$$;
revoke execute on function public.ajustar_estoque_para(uuid, numeric, text) from anon, public;
grant execute on function public.ajustar_estoque_para(uuid, numeric, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 15. Reajuste de preço: um UPDATE só (tudo ou nada) e uma vez por operação.
-- Cada clique no formulário leva um id de operação; repetir o mesmo id é recusado.
-- Os preços anteriores ficam guardados para conferência (e um desfazer no futuro).
create table public.reajustes_preco (
  id uuid primary key,
  percentual numeric(6, 2) not null check (percentual between -50 and 200 and percentual <> 0),
  quantidade integer not null default 0,
  precos_anteriores jsonb not null default '[]'::jsonb,
  feito_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create trigger reajustes_preco_atualizado_em before update on public.reajustes_preco
  for each row execute function public.tocar_atualizado_em();
create trigger reajustes_preco_historico after insert or update or delete on public.reajustes_preco
  for each row execute function public.registrar_alteracao();
alter table public.reajustes_preco enable row level security;
create policy "dono ve reajustes" on public.reajustes_preco for select to authenticated using (public.eh_dono());
-- Sem política de insert/update/delete: só a função abaixo grava.

create or replace function public.reajustar_precos(p_operacao uuid, p_percentual numeric)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fator numeric := 1 + p_percentual / 100;
  v_qtd integer;
begin
  if not public.eh_dono() then
    raise exception 'Só o dono reajusta preços.' using errcode = '42501';
  end if;
  if p_operacao is null then
    raise exception 'Operação sem identificador.' using errcode = 'P0001';
  end if;
  if p_percentual is null or p_percentual = 0 or p_percentual < -50 or p_percentual > 200 then
    raise exception 'Informe um percentual entre -50 e 200.' using errcode = 'P0001';
  end if;
  begin
    insert into public.reajustes_preco (id, percentual) values (p_operacao, p_percentual);
  exception when unique_violation then
    raise exception 'Esse reajuste já foi aplicado. Recarregue a página para fazer outro.' using errcode = 'P0001';
  end;

  update public.reajustes_preco r
     set precos_anteriores = coalesce((
           select jsonb_agg(jsonb_build_object('id', p.id, 'preco_venda', p.preco_venda, 'preco_balcao', p.preco_balcao))
             from public.produtos p where p.ativo), '[]'::jsonb)
   where r.id = p_operacao;

  update public.produtos
     set preco_venda = round(preco_venda * v_fator, 2),
         preco_balcao = case when preco_balcao is null then null else round(preco_balcao * v_fator, 2) end
   where ativo;
  get diagnostics v_qtd = row_count;

  update public.reajustes_preco set quantidade = v_qtd where id = p_operacao;
  return v_qtd;
end;
$$;
revoke execute on function public.reajustar_precos(uuid, numeric) from anon, public;
grant execute on function public.reajustar_precos(uuid, numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- 21. Ciclo de "pronta": cada vez que a OS entra em pronta (ou entregue sem passar por pronta)
-- vindo de outra situação, começa um ciclo novo. O aviso vale só para o ciclo em que foi feito.
alter table public.ordens_servico add column if not exists pronta_em timestamptz;

create or replace function public.ordens_servico_ciclo_pronta()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.situacao in ('pronta', 'entregue') then
    if tg_op = 'INSERT' then
      new.pronta_em := coalesce(new.pronta_em, now());
    elsif old.situacao not in ('pronta', 'entregue') then
      new.pronta_em := now();
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.ordens_servico_ciclo_pronta() from anon, authenticated, public;
create trigger ordens_servico_ciclo_pronta before insert or update of situacao on public.ordens_servico
  for each row execute function public.ordens_servico_ciclo_pronta();

-- OS que já estavam prontas ou entregues (e as importadas) ficam sem pronta_em: o ciclo delas é a
-- abertura da OS (mesma regra na tela e no gatilho dos avisos). Não alteramos essas OS aqui para não
-- mexer em atualizado_em (o Desfazer da importação olha essa coluna).

-- ---------------------------------------------------------------------------
-- 19 e 20. Avisos no WhatsApp.
-- aberto     = abriu o WhatsApp com a mensagem (ainda não quer dizer que mandou)
-- confirmado = quem abriu confirmou que mandou
-- reservado  = envio pela API em andamento (reserva por OS + ciclo, antes de chamar a Meta)
-- enviado    = a API da Meta aceitou (não garante que chegou no celular)
-- incerto    = a API não respondeu a tempo: pode ter ido ou não; não reenvia sozinho
-- erro       = a API recusou
alter table public.avisos_whatsapp add column if not exists ciclo timestamptz;
alter table public.avisos_whatsapp drop constraint if exists avisos_whatsapp_situacao_check;
alter table public.avisos_whatsapp
  add constraint avisos_whatsapp_situacao_check
  check (situacao in ('aberto', 'confirmado', 'reservado', 'enviado', 'incerto', 'erro'));

-- Avisos antigos ficam no ciclo atual da OS.
update public.avisos_whatsapp a
   set ciclo = coalesce(o.pronta_em, o.aberta_em)
  from public.ordens_servico o
 where o.id = a.os_id and a.ciclo is null;

-- O ciclo é sempre o do banco, nunca o que vem da tela.
create or replace function public.avisos_whatsapp_ciclo()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  select coalesce(o.pronta_em, o.aberta_em) into new.ciclo from public.ordens_servico o where o.id = new.os_id;
  return new;
end;
$$;
revoke execute on function public.avisos_whatsapp_ciclo() from anon, authenticated, public;
create trigger avisos_whatsapp_ciclo before insert on public.avisos_whatsapp
  for each row execute function public.avisos_whatsapp_ciclo();

-- Um envio pela API por OS e ciclo: a segunda reserva bate neste índice e não chama a Meta.
create unique index avisos_whatsapp_api_um_por_ciclo on public.avisos_whatsapp (os_id, tipo, ciclo)
  where meio = 'api' and situacao in ('reservado', 'enviado', 'incerto');

-- Pela tela só se registra: abertura e confirmação do link, ou a reserva da API.
drop policy if exists "equipe registra avisos_whatsapp" on public.avisos_whatsapp;
create policy "equipe registra avisos_whatsapp" on public.avisos_whatsapp for insert to authenticated
  with check (
    public.eh_usuario_ativo() and enviado_por = auth.uid()
    and ((meio = 'link' and situacao in ('aberto', 'confirmado')) or (meio = 'api' and situacao = 'reservado'))
  );

-- Fecha a reserva com o resultado da Meta. Só quem reservou, e só uma vez.
create or replace function public.concluir_aviso_api(p_id uuid, p_situacao text, p_erro text default null, p_id_mensagem text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_situacao not in ('enviado', 'incerto', 'erro') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  update public.avisos_whatsapp
     set situacao = p_situacao,
         erro = left(p_erro, 500),
         id_mensagem = left(p_id_mensagem, 200)
   where id = p_id and situacao = 'reservado' and enviado_por = auth.uid() and public.eh_usuario_ativo();
  return found;
end;
$$;
revoke execute on function public.concluir_aviso_api(uuid, text, text, text) from anon, public;
grant execute on function public.concluir_aviso_api(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 18. Nota registrada à mão duas vezes.
-- A mesma chave de acesso, ou o mesmo tipo + série + número, não entram duas vezes.
-- Notas canceladas não contam (dá para registrar de novo uma nota lançada errado e cancelada).
create unique index notas_fiscais_chave_unica on public.notas_fiscais (chave)
  where chave is not null and situacao <> 'cancelada';
create unique index notas_fiscais_numero_unico on public.notas_fiscais (tipo, coalesce(serie, ''), numero)
  where numero is not null and situacao <> 'cancelada';


-- Conferência (rode depois; tudo deve vir "ok"):
-- select 'gatilho estoque' as item, case when pg_get_functiondef('public.aplicar_movimento_estoque'::regproc) like '%not found%' then 'ok' else 'FALTA' end
-- union all select 'contagem', case when to_regproc('public.ajustar_estoque_para') is not null then 'ok' else 'FALTA' end
-- union all select 'reajuste', case when to_regproc('public.reajustar_precos') is not null then 'ok' else 'FALTA' end
-- union all select 'pronta_em', case when exists (select 1 from information_schema.columns where table_name = 'ordens_servico' and column_name = 'pronta_em') then 'ok' else 'FALTA' end
-- union all select 'aviso por ciclo', case when to_regclass('public.avisos_whatsapp_api_um_por_ciclo') is not null then 'ok' else 'FALTA' end
-- union all select 'nota única', case when to_regclass('public.notas_fiscais_numero_unico') is not null then 'ok' else 'FALTA' end
-- union all select 'RLS reajustes', case when (select relrowsecurity from pg_class where oid = 'public.reajustes_preco'::regclass) then 'ok' else 'FALTA' end;
