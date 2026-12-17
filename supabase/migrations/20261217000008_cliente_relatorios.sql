-- Fase 4: garantia, lembretes de revisão, avaliação pós-serviço e acompanhamento pelo link.

insert into public.configuracoes (chave, valor, descricao) values
  ('garantia_dias_padrao', '90'::jsonb, 'Dias de garantia dos serviços, contados da entrega'),
  ('revisao_meses', '6'::jsonb, 'Meses depois da entrega para lembrar o cliente da próxima revisão (0 desliga)')
on conflict (chave) do nothing;

alter table public.ordens_servico
  add column garantia_dias integer check (garantia_dias is null or garantia_dias >= 0),
  add column garantia_de uuid references public.ordens_servico (id) on delete set null; -- retorno em garantia de outra OS

-- Lembretes para o cliente (revisão, garantia acabando, outro).
create table public.lembretes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null default 'revisao' check (tipo in ('revisao', 'garantia', 'outro')),
  data date not null,
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  moto_id uuid references public.motos (id) on delete cascade,
  os_id uuid references public.ordens_servico (id) on delete set null,
  mensagem text,
  situacao text not null default 'pendente' check (situacao in ('pendente', 'enviado', 'descartado')),
  enviado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index lembretes_data_idx on public.lembretes (data) where situacao = 'pendente';
create unique index lembretes_revisao_os_idx on public.lembretes (os_id, tipo) where os_id is not null;

-- Avaliação do cliente depois da entrega (pelo mesmo link do orçamento).
create table public.avaliacoes (
  id uuid primary key default gen_random_uuid(),
  os_id uuid not null unique references public.ordens_servico (id) on delete cascade,
  nota integer not null check (nota between 0 and 10),
  comentario text,
  criado_em timestamptz not null default now()
);

-- Ao entregar: grava a garantia padrão e agenda o lembrete da próxima revisão.
create function public.ao_entregar_os()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_meses integer;
begin
  if new.situacao = 'entregue' and old.situacao <> 'entregue' then
    if new.garantia_dias is null then
      update public.ordens_servico
         set garantia_dias = coalesce((select (valor #>> '{}')::integer from public.configuracoes where chave = 'garantia_dias_padrao'), 90)
       where id = new.id;
    end if;
    v_meses := coalesce((select (valor #>> '{}')::integer from public.configuracoes where chave = 'revisao_meses'), 6);
    if v_meses > 0 then
      insert into public.lembretes (tipo, data, cliente_id, moto_id, os_id)
      values ('revisao', ((coalesce(new.finalizada_em, now()) at time zone 'America/Sao_Paulo')::date + make_interval(months => v_meses))::date,
              new.cliente_id, new.moto_id, new.id)
      on conflict (os_id, tipo) where os_id is not null do nothing;
    end if;
  end if;
  return new;
end;
$$;
create trigger ordens_servico_ao_entregar after update of situacao on public.ordens_servico
  for each row execute function public.ao_entregar_os();

-- Página pública: agora também mostra garantia e se já avaliou.
create or replace function public.os_publica(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'numero', o.numero,
    'situacao', o.situacao,
    'aberta_em', o.aberta_em,
    'previsao', o.previsao,
    'finalizada_em', o.finalizada_em,
    'garantia_ate', case when o.finalizada_em is not null and o.garantia_dias is not null
                         then ((o.finalizada_em at time zone 'America/Sao_Paulo')::date + o.garantia_dias) end,
    'defeito_relatado', o.defeito_relatado,
    'diagnostico', o.diagnostico,
    'desconto', o.desconto,
    'total_bruto', o.total_bruto,
    'total_liquido', o.total_liquido,
    'resposta_cliente', o.resposta_cliente,
    'respondido_em', o.respondido_em,
    'avaliou', exists (select 1 from public.avaliacoes a where a.os_id = o.id),
    'cliente', split_part(c.nome, ' ', 1),
    'placa', m.placa,
    'moto', concat_ws(' ', m.marca, m.modelo, m.ano),
    'oficina', (select cfg.valor #>> '{}' from public.configuracoes cfg where cfg.chave = 'nome_oficina'),
    'itens', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'tipo', i.tipo, 'descricao', i.descricao,
        'quantidade', i.quantidade, 'valor_unitario', i.valor_unitario, 'situacao', i.situacao
      ) order by i.criado_em), '[]'::jsonb)
      from public.itens_os i where i.os_id = o.id
    )
  )
  from public.ordens_servico o
  join public.clientes c on c.id = o.cliente_id
  join public.motos m on m.id = o.moto_id
  where o.token_publico = p_token and o.situacao <> 'cancelada';
$$;

create function public.avaliar_os_publica(p_token uuid, p_nota integer, p_comentario text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  select id into v_id from public.ordens_servico where token_publico = p_token and situacao = 'entregue';
  if v_id is null then raise exception 'A avaliação abre quando a moto é entregue.'; end if;
  if p_nota is null or p_nota < 0 or p_nota > 10 then raise exception 'Nota de 0 a 10.'; end if;
  insert into public.avaliacoes (os_id, nota, comentario) values (v_id, p_nota, left(nullif(trim(p_comentario), ''), 1000))
  on conflict (os_id) do nothing;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['lembretes'] loop
    execute format('create trigger %1$s_atualizado_em before update on public.%1$I for each row execute function public.tocar_atualizado_em()', t);
  end loop;
end;
$$;
create trigger lembretes_historico after insert or update or delete on public.lembretes for each row execute function public.registrar_alteracao();
create trigger avaliacoes_historico after insert or update or delete on public.avaliacoes for each row execute function public.registrar_alteracao();
alter table public.lembretes enable row level security;
alter table public.avaliacoes enable row level security;

create policy "equipe ve lembretes" on public.lembretes for select to authenticated using (public.eh_usuario_ativo());
create policy "equipe cria lembretes" on public.lembretes for insert to authenticated with check (public.eh_usuario_ativo());
create policy "equipe altera lembretes" on public.lembretes for update to authenticated using (public.eh_usuario_ativo()) with check (public.eh_usuario_ativo());
create policy "equipe apaga lembretes" on public.lembretes for delete to authenticated using (public.eh_usuario_ativo());
create policy "equipe ve avaliacoes" on public.avaliacoes for select to authenticated using (public.eh_usuario_ativo());
create policy "dono apaga avaliacoes" on public.avaliacoes for delete to authenticated using (public.eh_dono());

revoke execute on function public.ao_entregar_os() from anon, authenticated, public;
revoke all on function public.avaliar_os_publica(uuid, integer, text) from public;
grant execute on function public.avaliar_os_publica(uuid, integer, text) to anon, authenticated;
