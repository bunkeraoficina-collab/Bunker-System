-- Fase 1 (parte 3): link de aprovação do orçamento pelo cliente e checklist de entrada.

alter table public.ordens_servico
  add column token_publico uuid not null default gen_random_uuid(),
  add column checklist jsonb,
  add column resposta_cliente text check (resposta_cliente in ('aprovou', 'recusou')),
  add column respondido_em timestamptz,
  add column respondido_por text;

create unique index ordens_servico_token_publico_idx on public.ordens_servico (token_publico);

-- Página pública do orçamento: só o que o cliente precisa ver, achado pelo token do link.
create function public.os_publica(p_token uuid)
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
    'defeito_relatado', o.defeito_relatado,
    'diagnostico', o.diagnostico,
    'desconto', o.desconto,
    'total_bruto', o.total_bruto,
    'total_liquido', o.total_liquido,
    'resposta_cliente', o.resposta_cliente,
    'respondido_em', o.respondido_em,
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

-- Resposta do cliente: marca os itens recusados, aprova o resto e move a OS para "aprovada".
create function public.responder_os_publica(p_token uuid, p_recusados uuid[], p_nome text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_os public.ordens_servico;
  v_aprovados int;
begin
  select * into v_os from public.ordens_servico where token_publico = p_token for update;
  if not found or v_os.situacao = 'cancelada' then
    raise exception 'Orçamento não encontrado.';
  end if;
  if v_os.situacao not in ('orcamento', 'aguardando_aprovacao') then
    raise exception 'Esse orçamento já foi respondido. Fale com a oficina para mudar algo.';
  end if;

  update public.itens_os
     set situacao = case when id = any (coalesce(p_recusados, '{}')) then 'recusado' else 'aprovado' end
   where os_id = v_os.id;

  select count(*) into v_aprovados from public.itens_os where os_id = v_os.id and situacao = 'aprovado';

  update public.ordens_servico
     set resposta_cliente = case when v_aprovados > 0 then 'aprovou' else 'recusou' end,
         respondido_em = now(),
         respondido_por = left(nullif(trim(p_nome), ''), 120),
         situacao = case when v_aprovados > 0 then 'aprovada'::public.situacao_os else situacao end
   where id = v_os.id;

  return case when v_aprovados > 0 then 'aprovou' else 'recusou' end;
end;
$$;

revoke all on function public.os_publica(uuid) from public;
revoke all on function public.responder_os_publica(uuid, uuid[], text) from public;
grant execute on function public.os_publica(uuid) to anon, authenticated;
grant execute on function public.responder_os_publica(uuid, uuid[], text) to anon, authenticated;

-- Itens padrão do checklist de entrada (editáveis em Configurações no futuro).
insert into public.configuracoes (chave, valor, descricao)
values (
  'checklist_itens',
  '["Painel e luzes de aviso","Farol, lanterna e setas","Retrovisores","Buzina","Pneus","Freios","Corrente / relação","Carenagem e pintura (riscos, trincas)","Bancos","Documento da moto","Chave reserva","Capacete / acessórios"]'::jsonb,
  'Itens do checklist de entrada da OS'
)
on conflict (chave) do nothing;
