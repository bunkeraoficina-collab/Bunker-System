-- Segurança interna (auditoria de 18/12/2026).
-- 1) Conta criada fora do sistema não ganha acesso: perfil só vem de app_metadata
--    (que só a chave secreta grava) e quem se cadastrar sozinho entra desativado.
-- 2) Visitante sem login (anon) não tem permissão nenhuma nas tabelas, nem se o RLS
--    for desligado por engano. O link do cliente continua pelas funções públicas.
-- 3) Venda do balcão recusa pagamento negativo ou forma desconhecida.

-- ---------------------------------------------------------------------------
-- 1) Novas contas
-- ---------------------------------------------------------------------------
create or replace function public.criar_usuario_do_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_perfil public.perfil;
  v_ativo boolean;
  v_pedido text := new.raw_app_meta_data ->> 'perfil';
begin
  if not exists (select 1 from public.usuarios) then
    -- Primeira conta da oficina: vira dono.
    v_perfil := 'dono';
    v_ativo := true;
  elsif v_pedido in ('dono', 'atendente', 'mecanico')
        and coalesce((new.raw_app_meta_data ->> 'criado_pelo_dono')::boolean, false) then
    -- Criada pelo dono na tela Usuários (servidor com a chave secreta).
    v_perfil := v_pedido::public.perfil;
    v_ativo := true;
  else
    -- Qualquer outra (cadastro aberto, convite, provedor externo): entra sem acesso.
    -- O user_metadata é editável pelo próprio usuário, então nunca é usado para perfil.
    v_perfil := 'atendente';
    v_ativo := false;
  end if;

  insert into public.usuarios (id, nome, email, perfil, ativo)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'nome'), ''), split_part(new.email, '@', 1)), 120),
    new.email,
    v_perfil,
    v_ativo
  );
  return new;
end;
$$;

revoke execute on function public.criar_usuario_do_auth() from anon, authenticated, public;

-- ---------------------------------------------------------------------------
-- 2) Visitante sem login fora das tabelas
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- ---------------------------------------------------------------------------
-- 3) Venda do balcão: pagamentos só positivos e com forma válida
-- ---------------------------------------------------------------------------
create or replace function public.finalizar_venda(p_itens jsonb, p_pagamentos jsonb, p_cliente uuid, p_desconto numeric)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_venda public.vendas;
  v_bruto numeric;
  v_total numeric;
  v_pago numeric;
  v_caixa uuid;
  v_cat uuid;
  p jsonb;
begin
  if not public.eh_balcao() then raise exception 'Só dono e atendente vendem no balcão.'; end if;
  if jsonb_typeof(coalesce(p_itens, '[]')) <> 'array' or jsonb_typeof(coalesce(p_pagamentos, '[]')) <> 'array' then
    raise exception 'Dados da venda inválidos.';
  end if;
  if jsonb_array_length(coalesce(p_itens, '[]')) = 0 then raise exception 'Adicione pelo menos uma peça.'; end if;
  if jsonb_array_length(p_itens) > 200 or jsonb_array_length(coalesce(p_pagamentos, '[]')) > 20 then
    raise exception 'Venda grande demais.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_pagamentos, '[]')) x
     where (x->>'valor')::numeric < 0
        or (x->>'forma') not in ('dinheiro', 'pix', 'debito', 'credito', 'boleto', 'transferencia', 'outro')
  ) then
    raise exception 'Pagamento inválido.';
  end if;
  if coalesce(p_desconto, 0) < 0 then raise exception 'Desconto inválido.'; end if;

  insert into public.vendas (cliente_id, desconto) values (p_cliente, coalesce(p_desconto, 0)) returning * into v_venda;

  insert into public.itens_venda (venda_id, produto_id, descricao, quantidade, valor_unitario)
  select v_venda.id, pr.id, pr.descricao, (x->>'quantidade')::numeric, (x->>'valor_unitario')::numeric
    from jsonb_array_elements(p_itens) x
    join public.produtos pr on pr.id = (x->>'produto_id')::uuid;

  select sum(quantidade * valor_unitario) into v_bruto from public.itens_venda where venda_id = v_venda.id;
  v_total := greatest(coalesce(v_bruto, 0) - coalesce(p_desconto, 0), 0);
  update public.vendas set total = v_total where id = v_venda.id;

  select coalesce(sum((x->>'valor')::numeric), 0) into v_pago from jsonb_array_elements(coalesce(p_pagamentos, '[]')) x;
  if round(v_pago, 2) <> round(v_total, 2) then
    raise exception 'Os pagamentos (R$ %) não fecham com o total (R$ %).', to_char(v_pago, 'FM999G990D00'), to_char(v_total, 'FM999G990D00');
  end if;

  insert into public.movimentos_estoque (produto_id, quantidade, custo_unitario, origem, venda_id, observacao)
  select i.produto_id, -i.quantidade, pr.custo, 'balcao', v_venda.id, 'Venda #' || v_venda.numero
    from public.itens_venda i join public.produtos pr on pr.id = i.produto_id
   where i.venda_id = v_venda.id;

  select id into v_caixa from public.caixas where fechado_em is null limit 1;
  select id into v_cat from public.categorias where tipo = 'entrada' and nome = 'Venda de peças no balcão';
  for p in select * from jsonb_array_elements(coalesce(p_pagamentos, '[]')) loop
    if (p->>'valor')::numeric <= 0 then continue; end if;
    if p->>'forma' = 'dinheiro' and v_caixa is null then raise exception 'Para receber em dinheiro, abra o caixa do dia primeiro.'; end if;
    insert into public.lancamentos (tipo, descricao, valor, categoria_id, conta_id, forma, vencimento, pago_em, cliente_id, caixa_id, venda_id, origem)
    values ('entrada', 'Venda balcão #' || v_venda.numero, (p->>'valor')::numeric, v_cat, nullif(p->>'conta_id', '')::uuid,
            (p->>'forma')::public.forma_pagamento, (now() at time zone 'America/Sao_Paulo')::date, (now() at time zone 'America/Sao_Paulo')::date,
            p_cliente, v_caixa, v_venda.id, 'balcao');
  end loop;
  return v_venda.numero;
end;
$$;

revoke execute on function public.finalizar_venda(jsonb, jsonb, uuid, numeric) from anon, public;
grant execute on function public.finalizar_venda(jsonb, jsonb, uuid, numeric) to authenticated;
