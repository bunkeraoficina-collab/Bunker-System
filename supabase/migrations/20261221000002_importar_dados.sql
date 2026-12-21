-- Importar dados (virada do OficinaSystem), com Sobrescrever, Adicionar e Desfazer.
--
-- O navegador lê o ZIP de backup do OficinaSystem (um CSV por tipo), converte para o
-- formato do Bunker e chama importar_dados() direto no Supabase (o Worker não carrega os
-- dados). Tudo roda numa transação só: ou entra tudo, ou nada.
--
-- Antes de aplicar, importar_dados() guarda uma cópia de todas as tabelas de dados em
-- importacoes_dados.backup. desfazer_importacao() devolve o banco a essa cópia.
-- Só o dono importa e desfaz.

-- ---------------------------------------------------------------------------
-- Registro das importações (com a cópia de antes)
-- ---------------------------------------------------------------------------
create table public.importacoes_dados (
  id uuid primary key default gen_random_uuid(),
  origem text not null default 'oficinasystem',
  arquivo text,
  modo text not null check (modo in ('sobrescrever', 'adicionar')),
  resumo jsonb not null default '{}'::jsonb,
  backup jsonb not null,
  criado_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  desfeita_em timestamptz,
  desfeita_por uuid references public.usuarios (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create index importacoes_dados_criado_idx on public.importacoes_dados (criado_em desc);

comment on table public.importacoes_dados is
  'Cada importação de dados, com a cópia do banco de antes (backup) para o Desfazer. Gravada só pelas funções importar_dados e desfazer_importacao.';

alter table public.importacoes_dados enable row level security;
-- Só o dono vê. Ninguém grava direto: só as funções abaixo (security definer).
create policy "dono ve importacoes_dados" on public.importacoes_dados for select
  to authenticated using (public.eh_dono());

create trigger importacoes_dados_atualizado_em before update on public.importacoes_dados
  for each row execute function public.tocar_atualizado_em();
create trigger importacoes_dados_historico after insert or update or delete on public.importacoes_dados
  for each row execute function public.registrar_alteracao();

-- O histórico não copia a coluna "backup" (seria o banco inteiro a cada importação).
create or replace function public.registrar_alteracao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes jsonb;
  v_depois jsonb;
  v_campos text[];
  v_id text;
  v_nome text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_antes := to_jsonb(old) - 'atualizado_em' - 'backup';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_depois := to_jsonb(new) - 'atualizado_em' - 'backup';
  end if;

  if tg_op = 'UPDATE' then
    select array_agg(d.key order by d.key)
      into v_campos
      from jsonb_each(v_depois) d
     where d.value is distinct from v_antes -> d.key;
    -- Nada mudou de verdade: não registra.
    if v_campos is null then
      return new;
    end if;
  end if;

  v_id := coalesce(v_depois, v_antes) ->> (
    case when coalesce(v_depois, v_antes) ? 'id' then 'id' else 'chave' end
  );

  select u.nome into v_nome from public.usuarios u where u.id = auth.uid();

  insert into public.historico_alteracoes
    (tabela, registro_id, acao, campos_alterados, dados_antes, dados_depois, usuario_id, usuario_nome)
  values (
    tg_table_name,
    v_id,
    case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'alterou' else 'apagou' end,
    v_campos,
    v_antes,
    v_depois,
    auth.uid(),
    coalesce(v_nome, 'sistema')
  );

  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------------
-- Peças internas (não chamáveis pela API)
-- ---------------------------------------------------------------------------

-- Tabelas de dados da oficina, de pais para filhos. Ficam de fora: usuários,
-- configurações, histórico, contas (bancos/caixa físico) e caixas do dia.
create or replace function public.tabelas_de_dados()
returns text[] language sql immutable set search_path = ''
as $$
  select array[
    'categorias', 'fornecedores', 'servicos', 'produtos', 'maquinas_cartao', 'lancamentos_fixos',
    'clientes', 'motos', 'ordens_servico', 'kits', 'compras', 'vendas', 'lancamentos',
    'agendamentos', 'notas_fiscais', 'lembretes', 'avisos_whatsapp', 'avaliacoes',
    'movimentos_estoque', 'itens_os', 'itens_kit', 'itens_compra', 'itens_venda'
  ]
$$;

-- Cópia de todas as tabelas de dados, em JSON.
create or replace function public.copiar_dados()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  t text;
  v jsonb;
  r jsonb := '{}'::jsonb;
begin
  foreach t in array public.tabelas_de_dados() loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into v;
    r := r || jsonb_build_object(t, v);
  end loop;
  return r;
end;
$$;

-- Liga/desliga os gatilhos das tabelas de dados durante a importação. Assim a importação
-- não mexe no estoque, não recalcula OS uma a uma e não enche o histórico com milhares de
-- linhas (o registro fica em importacoes_dados). As chaves estrangeiras continuam valendo.
-- Se algo der errado, o rollback volta os gatilhos ao normal.
create or replace function public.gatilhos_de_dados(p_ligar boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t text;
begin
  foreach t in array public.tabelas_de_dados() loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I %s trigger user', t, case when p_ligar then 'enable' else 'disable' end);
  end loop;
end;
$$;

-- Apaga as tabelas pedidas, de filhos para pais.
create or replace function public.apagar_dados(p_tabelas text[])
returns void language plpgsql security definer set search_path = ''
as $$
declare
  lista text[] := public.tabelas_de_dados();
  i int;
begin
  for i in reverse array_length(lista, 1)..1 loop
    if lista[i] = any (p_tabelas) and to_regclass('public.' || lista[i]) is not null then
      execute format('delete from public.%I where true', lista[i]);
    end if;
  end loop;
end;
$$;

-- Numeração de OS, compras e vendas continua do maior número existente.
create or replace function public.acertar_numeracao()
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t text;
  v_max bigint;
begin
  foreach t in array array['ordens_servico', 'compras', 'vendas'] loop
    execute format('select max(numero) from public.%I', t) into v_max;
    perform setval(pg_get_serial_sequence('public.' || t, 'numero'), coalesce(v_max, 1), v_max is not null);
  end loop;
end;
$$;

-- Volta todas as tabelas de dados para a cópia.
create or replace function public.restaurar_dados(p_copia jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t text;
begin
  perform public.apagar_dados(public.tabelas_de_dados());
  foreach t in array public.tabelas_de_dados() loop
    if to_regclass('public.' || t) is null or not (p_copia ? t) then continue; end if;
    execute format(
      'insert into public.%1$I overriding system value select * from jsonb_populate_recordset(null::public.%1$I, $1)', t
    ) using p_copia -> t;
  end loop;
  perform public.acertar_numeracao();
end;
$$;

-- Grava os dados já convertidos para o formato do Bunker. Devolve a contagem por tipo:
-- novos (entraram) e iguais (já existiam; em Adicionar não são duplicados nem alterados).
--
-- Chaves de comparação no modo Adicionar:
--   clientes: CPF/CNPJ (só dígitos); sem documento, o nome
--   motos: placa
--   fornecedores: CNPJ; sem CNPJ, o nome
--   peças: código; sem código, descrição + marca
--   serviços: descrição
--   máquinas de cartão: nome
--   OS: número + placa (número já usado por outra moto: a OS entra com número novo)
--   lançamentos: a referência do sistema antigo gravada em "observacoes"
create or replace function public.gravar_importacao(p_dados jsonb, p_modo text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  adicionar boolean := p_modo = 'adicionar';
  v_max bigint;
  v_itens int;
  v_lanc_novos int;
  v_lanc_total int;
  v_resumo jsonb;
begin
  perform public.gatilhos_de_dados(false);

  if not adicionar then
    -- Sobrescrever: sai tudo, menos categorias e lançamentos fixos (configuração do financeiro).
    perform public.apagar_dados(array(
      select t from unnest(public.tabelas_de_dados()) t where t not in ('categorias', 'lancamentos_fixos')
    ));
  end if;

  -- Clientes ---------------------------------------------------------------
  drop table if exists pg_temp.m_cli;
  create temp table m_cli on commit drop as
  select d ->> 'ext' as ext, d as dado, gen_random_uuid() as novo_id,
         (select x.id from public.clientes x
           where adicionar and (
             (regexp_replace(coalesce(d ->> 'cpf_cnpj', ''), '\D', '', 'g') <> ''
               and regexp_replace(coalesce(x.cpf_cnpj, ''), '\D', '', 'g') = regexp_replace(d ->> 'cpf_cnpj', '\D', '', 'g'))
             or (regexp_replace(coalesce(d ->> 'cpf_cnpj', ''), '\D', '', 'g') = ''
               and lower(trim(x.nome)) = lower(trim(d ->> 'nome'))))
           order by x.criado_em limit 1) as existente
    from jsonb_array_elements(coalesce(p_dados -> 'clientes', '[]'::jsonb)) d;

  insert into public.clientes (id, nome, cpf_cnpj, telefone, email, endereco, observacoes, data_nascimento, ativo, criado_em)
  select m.novo_id, r.nome, r.cpf_cnpj, r.telefone, r.email, r.endereco, r.observacoes, r.data_nascimento,
         coalesce(r.ativo, true), coalesce(r.criado_em, now())
    from pg_temp.m_cli m, jsonb_populate_record(null::public.clientes, m.dado) r
   where m.existente is null;

  -- Fornecedores -----------------------------------------------------------
  drop table if exists pg_temp.m_forn;
  create temp table m_forn on commit drop as
  select d ->> 'ext' as ext, d as dado, gen_random_uuid() as novo_id,
         (select x.id from public.fornecedores x
           where adicionar and (
             (regexp_replace(coalesce(d ->> 'cnpj', ''), '\D', '', 'g') <> ''
               and regexp_replace(coalesce(x.cnpj, ''), '\D', '', 'g') = regexp_replace(d ->> 'cnpj', '\D', '', 'g'))
             or (regexp_replace(coalesce(d ->> 'cnpj', ''), '\D', '', 'g') = ''
               and lower(trim(x.nome)) = lower(trim(d ->> 'nome'))))
           order by x.criado_em limit 1) as existente
    from jsonb_array_elements(coalesce(p_dados -> 'fornecedores', '[]'::jsonb)) d;

  insert into public.fornecedores (id, nome, cnpj, telefone, email, contato, observacoes, ativo, criado_em)
  select m.novo_id, r.nome, r.cnpj, r.telefone, r.email, r.contato, r.observacoes, coalesce(r.ativo, true), coalesce(r.criado_em, now())
    from pg_temp.m_forn m, jsonb_populate_record(null::public.fornecedores, m.dado) r
   where m.existente is null;

  -- Peças ------------------------------------------------------------------
  drop table if exists pg_temp.m_prod;
  create temp table m_prod on commit drop as
  select d ->> 'ext' as ext, d as dado, gen_random_uuid() as novo_id,
         (select x.id from public.produtos x
           where adicionar and (
             (coalesce(d ->> 'codigo', '') <> '' and lower(trim(x.codigo)) = lower(trim(d ->> 'codigo')))
             or (coalesce(d ->> 'codigo', '') = ''
               and lower(trim(x.descricao)) = lower(trim(d ->> 'descricao'))
               and lower(trim(coalesce(x.marca, ''))) = lower(trim(coalesce(d ->> 'marca', '')))))
           order by x.criado_em limit 1) as existente
    from jsonb_array_elements(coalesce(p_dados -> 'produtos', '[]'::jsonb)) d;

  insert into public.produtos (id, codigo, descricao, marca, custo, preco_venda, preco_balcao, estoque_atual, estoque_minimo,
                               localizacao, codigos_similares, aplicacao_motos, ativo, criado_em)
  select m.novo_id, nullif(trim(r.codigo), ''), r.descricao, r.marca, coalesce(r.custo, 0), coalesce(r.preco_venda, 0), r.preco_balcao,
         coalesce(r.estoque_atual, 0), coalesce(r.estoque_minimo, 0), r.localizacao, r.codigos_similares, r.aplicacao_motos,
         coalesce(r.ativo, true), coalesce(r.criado_em, now())
    from pg_temp.m_prod m, jsonb_populate_record(null::public.produtos, m.dado) r
   where m.existente is null;

  -- Serviços ---------------------------------------------------------------
  drop table if exists pg_temp.m_serv;
  create temp table m_serv on commit drop as
  select d ->> 'ext' as ext, d as dado, gen_random_uuid() as novo_id,
         (select x.id from public.servicos x
           where adicionar and lower(trim(x.descricao)) = lower(trim(d ->> 'descricao'))
           order by x.criado_em limit 1) as existente
    from jsonb_array_elements(coalesce(p_dados -> 'servicos', '[]'::jsonb)) d;

  insert into public.servicos (id, descricao, preco, tempo_estimado_min, terceiro, vida_util_km, vida_util_meses, modelo_moto, ativo, criado_em)
  select m.novo_id, r.descricao, coalesce(r.preco, 0), r.tempo_estimado_min, coalesce(r.terceiro, false), r.vida_util_km,
         r.vida_util_meses, r.modelo_moto, coalesce(r.ativo, true), coalesce(r.criado_em, now())
    from pg_temp.m_serv m, jsonb_populate_record(null::public.servicos, m.dado) r
   where m.existente is null;

  -- Máquinas de cartão -----------------------------------------------------
  drop table if exists pg_temp.m_maq;
  create temp table m_maq on commit drop as
  select d ->> 'ext' as ext, d as dado, gen_random_uuid() as novo_id,
         (select x.id from public.maquinas_cartao x
           where adicionar and lower(trim(x.nome)) = lower(trim(d ->> 'nome'))
           order by x.criado_em limit 1) as existente
    from jsonb_array_elements(coalesce(p_dados -> 'maquinas', '[]'::jsonb)) d;

  insert into public.maquinas_cartao (id, nome, ativo, criado_em)
  select m.novo_id, r.nome, coalesce(r.ativo, true), coalesce(r.criado_em, now())
    from pg_temp.m_maq m, jsonb_populate_record(null::public.maquinas_cartao, m.dado) r
   where m.existente is null;

  -- Motos (precisam do cliente) --------------------------------------------
  drop table if exists pg_temp.m_moto;
  create temp table m_moto on commit drop as
  select d ->> 'ext' as ext, d as dado, gen_random_uuid() as novo_id,
         coalesce(c.existente, c.novo_id) as cliente_id,
         (select x.id from public.motos x
           where adicionar and x.placa = upper(regexp_replace(d ->> 'placa', '[^A-Za-z0-9]', '', 'g'))
           limit 1) as existente
    from jsonb_array_elements(coalesce(p_dados -> 'motos', '[]'::jsonb)) d
    join pg_temp.m_cli c on c.ext = d ->> 'cliente_ext';

  insert into public.motos (id, cliente_id, placa, marca, modelo, ano, cor, cilindrada, chassi, km_atual, observacoes, criado_em)
  select m.novo_id, m.cliente_id, upper(regexp_replace(r.placa, '[^A-Za-z0-9]', '', 'g')), r.marca, r.modelo, r.ano, r.cor,
         r.cilindrada, r.chassi, r.km_atual, r.observacoes, coalesce(r.criado_em, now())
    from pg_temp.m_moto m, jsonb_populate_record(null::public.motos, m.dado) r
   where m.existente is null;

  -- OS e itens -------------------------------------------------------------
  drop table if exists pg_temp.m_os;
  create temp table m_os on commit drop as
  select d ->> 'ext' as ext, d as dado, gen_random_uuid() as novo_id,
         coalesce(mm.existente, mm.novo_id) as moto_id,
         (d ->> 'numero')::bigint as numero,
         (select o.id from public.ordens_servico o
           where adicionar and o.numero = (d ->> 'numero')::bigint and o.moto_id = coalesce(mm.existente, mm.novo_id)) as existente,
         exists (select 1 from public.ordens_servico o where o.numero = (d ->> 'numero')::bigint) as numero_ocupado,
         0::bigint as numero_final
    from jsonb_array_elements(coalesce(p_dados -> 'os', '[]'::jsonb)) d
    join pg_temp.m_moto mm on mm.ext = d ->> 'moto_ext';

  -- Número já usado por outra OS: entra depois do maior número (do banco e da importação).
  select greatest(coalesce((select max(numero) from public.ordens_servico), 0), coalesce((select max(numero) from pg_temp.m_os), 0))
    into v_max;
  update pg_temp.m_os m set numero_final = case when m.numero_ocupado then v_max + n.ordem else m.numero end
    from (select ext, row_number() over (order by numero) as ordem from pg_temp.m_os where numero_ocupado and existente is null) n
   where n.ext = m.ext;
  update pg_temp.m_os set numero_final = numero where numero_final = 0;

  insert into public.ordens_servico (id, numero, situacao, cliente_id, moto_id, km_entrada, km_saida, defeito_relatado, diagnostico,
                                     observacoes, observacao_interna, aberta_em, finalizada_em, desconto)
  select m.novo_id, m.numero_final, r.situacao, mo.cliente_id, m.moto_id, r.km_entrada, r.km_saida, r.defeito_relatado,
         r.diagnostico, r.observacoes,
         nullif(concat_ws(E'\n', r.observacao_interna,
           case when m.numero_final <> m.numero then format('Número no sistema antigo: %s', m.numero) end), ''),
         coalesce(r.aberta_em, now()),
         case when r.situacao = 'entregue' then coalesce(r.finalizada_em, r.aberta_em, now()) end,
         coalesce(r.desconto, 0)
    from pg_temp.m_os m
    join public.motos mo on mo.id = m.moto_id
    cross join lateral jsonb_populate_record(null::public.ordens_servico, m.dado - 'numero') r
   where m.existente is null;

  insert into public.itens_os (os_id, tipo, produto_id, servico_id, descricao, quantidade, valor_unitario, situacao, criado_em)
  select m.novo_id, i ->> 'tipo', mp.ext_id, ms.ext_id, i ->> 'descricao', (i ->> 'quantidade')::numeric,
         (i ->> 'valor_unitario')::numeric, coalesce(i ->> 'situacao', 'aprovado'),
         coalesce((m.dado ->> 'aberta_em')::timestamptz, now())
    from pg_temp.m_os m
    cross join lateral jsonb_array_elements(coalesce(m.dado -> 'itens', '[]'::jsonb)) i
    left join lateral (select coalesce(p.existente, p.novo_id) as ext_id from pg_temp.m_prod p where p.ext = i ->> 'produto_ext') mp on true
    left join lateral (select coalesce(s.existente, s.novo_id) as ext_id from pg_temp.m_serv s where s.ext = i ->> 'servico_ext') ms on true
   where m.existente is null;
  get diagnostics v_itens = row_count;

  -- Totais das OS novas (os gatilhos estão desligados).
  update public.ordens_servico o
     set total_bruto = t.bruto, total_liquido = greatest(t.bruto - o.desconto, 0)
    from (select m.novo_id as id,
                 coalesce((select sum(round(i.quantidade * i.valor_unitario, 2)) from public.itens_os i
                            where i.os_id = m.novo_id and i.situacao = 'aprovado'), 0) as bruto
            from pg_temp.m_os m where m.existente is null) t
   where o.id = t.id;

  -- Financeiro -------------------------------------------------------------
  insert into public.categorias (tipo, nome)
  select distinct d ->> 'tipo', trim(d ->> 'categoria')
    from jsonb_array_elements(coalesce(p_dados -> 'lancamentos', '[]'::jsonb)) d
   where coalesce(trim(d ->> 'categoria'), '') <> ''
  on conflict (tipo, nome) do nothing;

  select count(*) into v_lanc_total from jsonb_array_elements(coalesce(p_dados -> 'lancamentos', '[]'::jsonb));

  insert into public.lancamentos (tipo, descricao, valor, categoria_id, conta_id, forma, vencimento, pago_em, os_id, cliente_id,
                                  fornecedor_id, parcelas, observacoes, origem, maquina_id, taxa_cartao, juros, desconto, criado_em)
  select r.tipo, r.descricao, r.valor,
         (select c.id from public.categorias c where c.tipo = r.tipo and c.nome = trim(d ->> 'categoria')),
         (select ct.id from public.contas ct where ct.ativo and r.forma = any (ct.formas) order by ct.criado_em limit 1),
         r.forma, r.vencimento, r.pago_em,
         (select coalesce(o.existente, o.novo_id) from pg_temp.m_os o where o.ext = d ->> 'os_ext'),
         (select coalesce(c.existente, c.novo_id) from pg_temp.m_cli c where c.ext = d ->> 'cliente_ext'),
         (select coalesce(f.existente, f.novo_id) from pg_temp.m_forn f where f.ext = d ->> 'fornecedor_ext'),
         r.parcelas, r.observacoes, 'importacao',
         (select coalesce(q.existente, q.novo_id) from pg_temp.m_maq q where q.ext = d ->> 'maquina_ext'),
         coalesce(r.taxa_cartao, 0), coalesce(r.juros, 0), coalesce(r.desconto, 0), coalesce(r.criado_em, now())
    from jsonb_array_elements(coalesce(p_dados -> 'lancamentos', '[]'::jsonb)) d
    cross join lateral jsonb_populate_record(null::public.lancamentos, d) r
   where not (adicionar and exists (
     select 1 from public.lancamentos x where x.origem = 'importacao' and x.observacoes = r.observacoes));
  get diagnostics v_lanc_novos = row_count;

  perform public.acertar_numeracao();
  perform public.gatilhos_de_dados(true);

  select jsonb_build_object(
    'clientes', jsonb_build_object('novos', count(*) filter (where existente is null), 'iguais', count(*) filter (where existente is not null)),
    'fornecedores', (select jsonb_build_object('novos', count(*) filter (where existente is null), 'iguais', count(*) filter (where existente is not null)) from pg_temp.m_forn),
    'produtos', (select jsonb_build_object('novos', count(*) filter (where existente is null), 'iguais', count(*) filter (where existente is not null)) from pg_temp.m_prod),
    'servicos', (select jsonb_build_object('novos', count(*) filter (where existente is null), 'iguais', count(*) filter (where existente is not null)) from pg_temp.m_serv),
    'maquinas', (select jsonb_build_object('novos', count(*) filter (where existente is null), 'iguais', count(*) filter (where existente is not null)) from pg_temp.m_maq),
    'motos', (select jsonb_build_object('novos', count(*) filter (where existente is null), 'iguais', count(*) filter (where existente is not null)) from pg_temp.m_moto),
    'os', (select jsonb_build_object('novos', count(*) filter (where existente is null), 'iguais', count(*) filter (where existente is not null),
                                     'renumeradas', count(*) filter (where existente is null and numero_final <> numero)) from pg_temp.m_os),
    'itens_os', jsonb_build_object('novos', v_itens, 'iguais', 0),
    'lancamentos', jsonb_build_object('novos', v_lanc_novos, 'iguais', v_lanc_total - v_lanc_novos)
  ) into v_resumo
  from pg_temp.m_cli;

  return v_resumo;
end;
$$;

-- ---------------------------------------------------------------------------
-- Funções chamadas pela tela (só o dono)
-- ---------------------------------------------------------------------------

-- p_aplicar = false: prévia. Faz a importação de verdade e desfaz na hora (nada fica
-- gravado), devolvendo quantos registros são novos e quantos já existiam.
-- p_aplicar = true: guarda a cópia de antes, importa e registra em importacoes_dados.
create or replace function public.importar_dados(p_dados jsonb, p_modo text, p_aplicar boolean default false, p_arquivo text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_resumo jsonb;
  v_copia jsonb;
  v_id uuid;
begin
  if not public.eh_dono() then
    raise exception 'Só o dono importa dados.' using errcode = '42501';
  end if;
  if p_modo is null or p_modo not in ('sobrescrever', 'adicionar') then
    raise exception 'Modo de importação inválido.';
  end if;
  if jsonb_typeof(p_dados) is distinct from 'object' then
    raise exception 'Dados de importação inválidos.';
  end if;

  if not p_aplicar then
    begin
      v_resumo := public.gravar_importacao(p_dados, p_modo);
      raise exception using errcode = 'BKPRV', message = 'previa';
    exception when sqlstate 'BKPRV' then
      null; -- tudo o que foi gravado volta atrás; o resumo fica.
    end;
    return v_resumo || jsonb_build_object('previa', true);
  end if;

  -- Uma importação por vez.
  lock table public.importacoes_dados in exclusive mode;

  v_copia := public.copiar_dados();
  v_resumo := public.gravar_importacao(p_dados, p_modo);
  insert into public.importacoes_dados (arquivo, modo, resumo, backup)
  values (left(p_arquivo, 200), p_modo, v_resumo, v_copia)
  returning id into v_id;

  return v_resumo || jsonb_build_object('id', v_id);
end;
$$;

-- Volta o banco para como estava antes da importação. Tudo o que foi feito depois dela
-- também volta. Só a importação mais recente ainda não desfeita pode ser desfeita.
create or replace function public.desfazer_importacao(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v public.importacoes_dados;
begin
  if not public.eh_dono() then
    raise exception 'Só o dono desfaz importações.' using errcode = '42501';
  end if;
  lock table public.importacoes_dados in exclusive mode;

  select * into v from public.importacoes_dados where id = p_id;
  if not found then
    raise exception 'Importação não encontrada.';
  end if;
  if v.desfeita_em is not null then
    raise exception 'Essa importação já foi desfeita.';
  end if;
  if exists (select 1 from public.importacoes_dados where criado_em > v.criado_em and desfeita_em is null) then
    raise exception 'Desfaça primeiro a importação mais recente.';
  end if;

  perform public.gatilhos_de_dados(false);
  perform public.restaurar_dados(v.backup);
  perform public.gatilhos_de_dados(true);

  update public.importacoes_dados set desfeita_em = now(), desfeita_por = auth.uid() where id = p_id;
end;
$$;

-- Permissões: as peças internas ninguém chama pela API; as duas da tela, só logado
-- (e cada uma confere se é o dono).
revoke all on function public.tabelas_de_dados() from public, anon, authenticated;
revoke all on function public.copiar_dados() from public, anon, authenticated;
revoke all on function public.gatilhos_de_dados(boolean) from public, anon, authenticated;
revoke all on function public.apagar_dados(text[]) from public, anon, authenticated;
revoke all on function public.acertar_numeracao() from public, anon, authenticated;
revoke all on function public.restaurar_dados(jsonb) from public, anon, authenticated;
revoke all on function public.gravar_importacao(jsonb, text) from public, anon, authenticated;
revoke all on function public.importar_dados(jsonb, text, boolean, text) from public, anon;
revoke all on function public.desfazer_importacao(uuid) from public, anon;
grant execute on function public.importar_dados(jsonb, text, boolean, text) to authenticated;
grant execute on function public.desfazer_importacao(uuid) to authenticated;
