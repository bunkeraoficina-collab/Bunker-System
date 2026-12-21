-- Frente A da auditoria de 21/12/2026: exportação completa e consistente, prévia sem
-- efeitos, Desfazer que não apaga trabalho feito depois e Sobrescrever com trava.
--
-- Itens do relatório: 22, 23, 24 (exportação), 25 (prévia mexia na numeração),
-- 26 (Desfazer apagava trabalho posterior), 27 (Sobrescrever com linhas rejeitadas).

-- ---------------------------------------------------------------------------
-- Tabelas de dados: agora dinâmicas, em ordem de chave estrangeira (pais antes)
-- ---------------------------------------------------------------------------
-- Todas as tabelas de public, menos as de sistema/configuração. Tabela nova de outra
-- parte do sistema entra sozinha no Sobrescrever, na cópia do Desfazer e na exportação.
create or replace function public.tabelas_fora_dos_dados()
returns text[] language sql immutable set search_path = ''
as $$
  select array['usuarios', 'configuracoes', 'historico_alteracoes', 'contas', 'caixas', 'importacoes_dados']
$$;

create or replace function public.tabelas_de_dados()
returns text[] language plpgsql stable set search_path = ''
as $$
declare
  restantes text[];
  ordem text[] := '{}';
  prontas text[];
begin
  select coalesce(array_agg(c.relname::text order by c.relname), '{}') into restantes
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and c.relname <> all (public.tabelas_fora_dos_dados());

  -- Ordenação topológica: entra a tabela cujos pais (dentro da lista) já entraram.
  while cardinality(restantes) > 0 loop
    select coalesce(array_agg(t order by t), '{}') into prontas
      from unnest(restantes) t
     where not exists (
       select 1 from pg_constraint k
        where k.contype = 'f'
          and k.conrelid = ('public.' || quote_ident(t))::regclass
          and k.confrelid <> k.conrelid
          and (select r.relname::text from pg_class r where r.oid = k.confrelid) = any (restantes));
    if cardinality(prontas) = 0 then
      -- Ciclo entre tabelas (não deveria acontecer): põe o resto em ordem alfabética.
      ordem := ordem || restantes;
      exit;
    end if;
    ordem := ordem || prontas;
    restantes := array(select t from unnest(restantes) t where t <> all (prontas));
  end loop;
  return ordem;
end;
$$;

-- Registro das importações: o que entrou em cada uma (Desfazer por lote).
alter table public.importacoes_dados add column if not exists inseridos jsonb;
comment on column public.importacoes_dados.inseridos is
  'IDs gravados pela importação, por tabela. O Desfazer de uma importação "Adicionar" apaga só esses registros.';

-- O histórico também não copia a lista de IDs (pode ser grande).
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
    v_antes := to_jsonb(old) - 'atualizado_em' - 'backup' - 'inseridos';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_depois := to_jsonb(new) - 'atualizado_em' - 'backup' - 'inseridos';
  end if;

  if tg_op = 'UPDATE' then
    select array_agg(d.key order by d.key)
      into v_campos
      from jsonb_each(v_depois) d
     where d.value is distinct from v_antes -> d.key;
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

-- Restaurar: só apaga e devolve as tabelas que estão na cópia. Tabela criada depois da
-- cópia fica como está (se ela apontar para algo que sumiu, a chave estrangeira barra e
-- nada é feito).
create or replace function public.restaurar_dados(p_copia jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t text;
begin
  perform public.apagar_dados(array(select x from unnest(public.tabelas_de_dados()) x where p_copia ? x));
  foreach t in array public.tabelas_de_dados() loop
    if not (p_copia ? t) then continue; end if;
    execute format(
      'insert into public.%1$I overriding system value select * from jsonb_populate_recordset(null::public.%1$I, $1)', t
    ) using p_copia -> t;
  end loop;
  perform public.acertar_numeracao();
end;
$$;

-- ---------------------------------------------------------------------------
-- O que mudou nas tabelas de dados depois de um momento (para travar o Desfazer)
-- ---------------------------------------------------------------------------
-- Conta, por tabela, alterações posteriores a p_desde: pelo histórico (criou, alterou,
-- apagou) e pelas colunas atualizado_em/criado_em (pega também o que foi gravado com
-- os gatilhos desligados, como outra importação). Com p_ids, olha só esses registros.
create or replace function public.alteracoes_depois(p_desde timestamptz, p_ids jsonb default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  t text;
  v_n bigint;
  v_col text;
  r jsonb := '{}'::jsonb;
  v_ids text[];
begin
  foreach t in array public.tabelas_de_dados() loop
    if p_ids is not null and not (p_ids ? t) then continue; end if;
    v_ids := case when p_ids is null then null else array(select jsonb_array_elements_text(p_ids -> t)) end;

    select count(*) into v_n from public.historico_alteracoes h
     where h.tabela = t and h.criado_em > p_desde and (v_ids is null or h.registro_id = any (v_ids));

    select c.column_name into v_col from information_schema.columns c
     where c.table_schema = 'public' and c.table_name = t and c.column_name in ('atualizado_em', 'criado_em')
     order by c.column_name = 'atualizado_em' desc limit 1;
    if v_col is not null and v_n = 0 then
      execute format('select count(*) from public.%I where %I > $1 and ($2::text[] is null or id::text = any ($2))', t, v_col)
        into v_n using p_desde, v_ids;
    end if;
    if v_n > 0 then r := r || jsonb_build_object(t, v_n); end if;
  end loop;
  return r;
end;
$$;

-- Registros fora do lote que apontam (chave estrangeira) para registros do lote.
create or replace function public.dependentes_do_lote(p_ids jsonb)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  k record;
  v_n bigint;
  r jsonb := '{}'::jsonb;
begin
  for k in
    select fc.relname::text as filho, a.attname::text as coluna, pc.relname::text as pai
      from pg_constraint c
      join pg_class fc on fc.oid = c.conrelid
      join pg_class pc on pc.oid = c.confrelid
      join pg_namespace n on n.oid = fc.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and n.nspname = 'public' and cardinality(c.conkey) = 1
       and p_ids ? pc.relname::text
  loop
    execute format(
      'select count(*) from public.%I x where x.%I::text = any ($1) and not (x.id::text = any ($2))',
      k.filho, k.coluna)
      into v_n
      using array(select jsonb_array_elements_text(p_ids -> k.pai)),
            array(select jsonb_array_elements_text(coalesce(p_ids -> k.filho, '[]'::jsonb)));
    if v_n > 0 then r := r || jsonb_build_object(k.filho, coalesce((r ->> k.filho)::bigint, 0) + v_n); end if;
  end loop;
  return r;
end;
$$;

-- Texto legível de {"lancamentos": 2, "ordens_servico": 1}.
create or replace function public.descrever_contagem(p jsonb)
returns text language sql immutable set search_path = ''
as $$
  select string_agg(format('%s: %s', replace(key, '_', ' '), value), ', ' order by key) from jsonb_each_text(p)
$$;

-- ---------------------------------------------------------------------------
-- Gravação (agora com p_previa: a prévia não mexe na numeração)
-- ---------------------------------------------------------------------------
drop function if exists public.gravar_importacao(jsonb, text);

create function public.gravar_importacao(p_dados jsonb, p_modo text, p_previa boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  adicionar boolean := p_modo = 'adicionar';
  v_max bigint;
  v_itens int;
  v_lanc_novos int;
  v_lanc_total int;
  v_resumo jsonb;
  v_somem jsonb := '{}'::jsonb;
  v_apagar text[];
  v_n bigint;
  t text;
  v_ids_itens uuid[];
  v_ids_lanc uuid[];
  v_ids_cat uuid[];
begin
  perform public.gatilhos_de_dados(false);

  if not adicionar then
    -- Sobrescrever: sai tudo, menos categorias e lançamentos fixos (configuração do financeiro).
    -- Antes, conta quantos registros de cada tabela vão sumir (a prévia mostra).
    v_apagar := array(select x from unnest(public.tabelas_de_dados()) x where x not in ('categorias', 'lancamentos_fixos'));
    foreach t in array v_apagar loop
      execute format('select count(*) from public.%I', t) into v_n;
      if v_n > 0 then v_somem := v_somem || jsonb_build_object(t, v_n); end if;
    end loop;
    perform public.apagar_dados(v_apagar);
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

  with ins as (
  insert into public.itens_os (os_id, tipo, produto_id, servico_id, descricao, quantidade, valor_unitario, situacao, criado_em)
  select m.novo_id, i ->> 'tipo', mp.ext_id, ms.ext_id, i ->> 'descricao', (i ->> 'quantidade')::numeric,
         (i ->> 'valor_unitario')::numeric, coalesce(i ->> 'situacao', 'aprovado'),
         coalesce((m.dado ->> 'aberta_em')::timestamptz, now())
    from pg_temp.m_os m
    cross join lateral jsonb_array_elements(coalesce(m.dado -> 'itens', '[]'::jsonb)) i
    left join lateral (select coalesce(p.existente, p.novo_id) as ext_id from pg_temp.m_prod p where p.ext = i ->> 'produto_ext') mp on true
    left join lateral (select coalesce(s.existente, s.novo_id) as ext_id from pg_temp.m_serv s where s.ext = i ->> 'servico_ext') ms on true
   where m.existente is null
  returning id)
  select coalesce(array_agg(id), '{}'), count(*) into v_ids_itens, v_itens from ins;

  -- Totais das OS novas (os gatilhos estão desligados).
  update public.ordens_servico o
     set total_bruto = t.bruto, total_liquido = greatest(t.bruto - o.desconto, 0)
    from (select m.novo_id as id,
                 coalesce((select sum(round(i.quantidade * i.valor_unitario, 2)) from public.itens_os i
                            where i.os_id = m.novo_id and i.situacao = 'aprovado'), 0) as bruto
            from pg_temp.m_os m where m.existente is null) t
   where o.id = t.id;

  -- Financeiro -------------------------------------------------------------
  with ins as (
  insert into public.categorias (tipo, nome)
  select distinct d ->> 'tipo', trim(d ->> 'categoria')
    from jsonb_array_elements(coalesce(p_dados -> 'lancamentos', '[]'::jsonb)) d
   where coalesce(trim(d ->> 'categoria'), '') <> ''
  on conflict (tipo, nome) do nothing
  returning id)
  select coalesce(array_agg(id), '{}') into v_ids_cat from ins;

  select count(*) into v_lanc_total from jsonb_array_elements(coalesce(p_dados -> 'lancamentos', '[]'::jsonb));

  with ins as (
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
     -- A referência é o texto até o primeiro ")": o que vem depois (notas) pode mudar entre versões.
     select 1 from public.lancamentos x
      where x.origem = 'importacao' and split_part(x.observacoes, ')', 1) = split_part(r.observacoes, ')', 1)))
  returning id)
  select coalesce(array_agg(id), '{}'), count(*) into v_ids_lanc, v_lanc_novos from ins;

  -- A prévia não mexe na numeração: setval não volta atrás no rollback.
  if not p_previa then
    perform public.acertar_numeracao();
  end if;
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

  -- O que vai sumir (só Sobrescrever) e o que entrou, por tabela (para o Desfazer por lote).
  v_resumo := v_resumo || jsonb_build_object('somem', v_somem, 'inseridos', jsonb_strip_nulls(jsonb_build_object(
    'clientes', (select jsonb_agg(novo_id) from pg_temp.m_cli where existente is null),
    'fornecedores', (select jsonb_agg(novo_id) from pg_temp.m_forn where existente is null),
    'produtos', (select jsonb_agg(novo_id) from pg_temp.m_prod where existente is null),
    'servicos', (select jsonb_agg(novo_id) from pg_temp.m_serv where existente is null),
    'maquinas_cartao', (select jsonb_agg(novo_id) from pg_temp.m_maq where existente is null),
    'motos', (select jsonb_agg(novo_id) from pg_temp.m_moto where existente is null),
    'ordens_servico', (select jsonb_agg(novo_id) from pg_temp.m_os where existente is null),
    'itens_os', nullif(to_jsonb(v_ids_itens), '[]'::jsonb),
    'categorias', nullif(to_jsonb(v_ids_cat), '[]'::jsonb),
    'lancamentos', nullif(to_jsonb(v_ids_lanc), '[]'::jsonb))));

  return v_resumo;
end;
$$;

-- ---------------------------------------------------------------------------
-- Funções chamadas pela tela (só o dono)
-- ---------------------------------------------------------------------------
drop function if exists public.importar_dados(jsonb, text, boolean, text);

-- p_aplicar = false: prévia. Roda a gravação e desfaz na hora; não mexe na numeração
-- (sem setval) e devolve novos, já existentes e, no Sobrescrever, o que vai sumir.
-- p_rejeitadas: linhas do arquivo que o navegador não conseguiu converter.
-- Sobrescrever é recusado com linha rejeitada ou arquivo sem clientes.
create function public.importar_dados(p_dados jsonb, p_modo text, p_aplicar boolean default false,
                                      p_arquivo text default null, p_rejeitadas integer default 0)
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
  if p_modo = 'sobrescrever' then
    if coalesce(p_rejeitadas, 0) > 0 then
      raise exception 'Sobrescrever bloqueado: % linha(s) do arquivo foram rejeitadas. Corrija o arquivo ou use Adicionar.', p_rejeitadas;
    end if;
    if jsonb_array_length(coalesce(p_dados -> 'clientes', '[]'::jsonb)) = 0 then
      raise exception 'Sobrescrever bloqueado: o arquivo não traz nenhum cliente.';
    end if;
  end if;

  if not p_aplicar then
    begin
      v_resumo := public.gravar_importacao(p_dados, p_modo, true);
      raise exception using errcode = 'BKPRV', message = 'previa';
    exception when sqlstate 'BKPRV' then
      null; -- tudo o que foi gravado volta atrás; o resumo fica.
    end;
    return (v_resumo - 'inseridos') || jsonb_build_object('previa', true);
  end if;

  -- Uma importação por vez.
  lock table public.importacoes_dados in exclusive mode;

  v_copia := public.copiar_dados();
  v_resumo := public.gravar_importacao(p_dados, p_modo, false);
  insert into public.importacoes_dados (arquivo, modo, resumo, backup, inseridos)
  values (left(p_arquivo, 200), p_modo, v_resumo - 'inseridos', v_copia, v_resumo -> 'inseridos')
  returning id into v_id;

  return (v_resumo - 'inseridos') || jsonb_build_object('id', v_id);
end;
$$;

drop function if exists public.desfazer_importacao(uuid);

-- Desfazer sem perder trabalho feito depois:
--  * Adicionar (com a lista do que entrou): apaga só os registros da importação. Bloqueia se
--    algum deles foi alterado depois ou se algo feito depois aponta para eles (ex.: um
--    recebimento numa OS importada).
--  * Sobrescrever (ou importação antiga, sem a lista): volta a cópia inteira. Bloqueia se
--    houve qualquer alteração nas tabelas de dados depois da importação.
create function public.desfazer_importacao(p_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v public.importacoes_dados;
  v_mudou jsonb;
  v_dep jsonb;
  lista text[];
  i int;
  v_n bigint;
  v_apagados jsonb := '{}'::jsonb;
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

  if v.modo = 'adicionar' and v.inseridos is not null then
    v_mudou := public.alteracoes_depois(v.criado_em, v.inseridos);
    if v_mudou <> '{}'::jsonb then
      raise exception 'Desfazer bloqueado: registros desta importação foram alterados depois dela (%). Ajuste esses registros à mão.',
        public.descrever_contagem(v_mudou);
    end if;
    v_dep := public.dependentes_do_lote(v.inseridos);
    if v_dep <> '{}'::jsonb then
      raise exception 'Desfazer bloqueado: há registros feitos depois que usam dados desta importação (%). Nada foi apagado.',
        public.descrever_contagem(v_dep);
    end if;

    perform public.gatilhos_de_dados(false);
    lista := public.tabelas_de_dados();
    for i in reverse array_length(lista, 1)..1 loop
      if v.inseridos ? lista[i] then
        execute format('delete from public.%I where id::text = any ($1)', lista[i])
          using array(select jsonb_array_elements_text(v.inseridos -> lista[i]));
        get diagnostics v_n = row_count;
        if v_n > 0 then v_apagados := v_apagados || jsonb_build_object(lista[i], v_n); end if;
      end if;
    end loop;
    perform public.gatilhos_de_dados(true);
  else
    v_mudou := public.alteracoes_depois(v.criado_em, null);
    if v_mudou <> '{}'::jsonb then
      raise exception 'Desfazer bloqueado: houve alterações depois desta importação (%). Voltar a cópia apagaria esse trabalho.',
        public.descrever_contagem(v_mudou);
    end if;
    perform public.gatilhos_de_dados(false);
    perform public.restaurar_dados(v.backup);
    perform public.gatilhos_de_dados(true);
  end if;

  update public.importacoes_dados set desfeita_em = now(), desfeita_por = auth.uid() where id = p_id;
  return jsonb_build_object('apagados', v_apagados);
end;
$$;

-- ---------------------------------------------------------------------------
-- Exportação de dados (ZIP): tudo numa leitura só, com contagens e somas de controle
-- ---------------------------------------------------------------------------
-- stable: todas as consultas usam o mesmo retrato do banco (uma venda feita durante a
-- exportação aparece inteira ou fica toda para a próxima). Sem limite de linhas e sem
-- paginação: a contagem de cada tabela vem do mesmo retrato e a rota confere o CSV.
-- Fica de fora: usuários, o link secreto do cliente (token_publico) e a cópia interna do
-- Desfazer (importacoes_dados.backup e inseridos).
create or replace function public.exportar_dados()
returns json language plpgsql stable security definer set search_path = ''
as $$
declare
  t record;
  v_cols text[];
  v_pk text;
  v_linhas json;
  v_n bigint;
  r jsonb := '{}'::jsonb;
  partes text[] := '{}';
begin
  if not public.eh_dono() then
    raise exception 'Só o dono exporta os dados.' using errcode = '42501';
  end if;

  for t in
    select c.oid, c.relname::text as nome
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'usuarios'
     order by c.relname
  loop
    select array_agg(a.attname::text order by a.attnum) into v_cols
      from pg_attribute a
     where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
       and not (t.nome = 'ordens_servico' and a.attname = 'token_publico')
       and not (t.nome = 'importacoes_dados' and a.attname in ('backup', 'inseridos'));

    -- Ordem estável: pela chave primária (ou pela primeira coluna).
    select string_agg(quote_ident(a.attname), ', ' order by array_position(i.indkey::int2[], a.attnum)) into v_pk
      from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
     where i.indrelid = t.oid and i.indisprimary;
    v_pk := coalesce(v_pk, quote_ident(v_cols[1]));

    execute format('select coalesce(json_agg(x order by %s), ''[]''::json), count(*) from (select %s from public.%I) x',
                   v_pk, (select string_agg(quote_ident(c), ', ') from unnest(v_cols) c), t.nome)
      into v_linhas, v_n;
    r := r || jsonb_build_object(t.nome, jsonb_build_object('colunas', to_jsonb(v_cols), 'total', v_n));
    partes := partes || format('%s:%s', to_json(t.nome), v_linhas);
  end loop;

  return format('{"versao_formato":2,"versao_banco":"20261221000100","gerado_em":%s,"tabelas":%s,"somas":%s,"linhas":{%s}}',
    to_json(now()), r,
    jsonb_build_object(
      'os_total_liquido', (select coalesce(sum(total_liquido), 0) from public.ordens_servico),
      'lancamentos_entrada', (select coalesce(sum(valor), 0) from public.lancamentos where tipo = 'entrada'),
      'lancamentos_saida', (select coalesce(sum(valor), 0) from public.lancamentos where tipo = 'saida'),
      'estoque_pecas', (select coalesce(sum(estoque_atual), 0) from public.produtos)),
    array_to_string(partes, ','))::json;
end;
$$;

-- Permissões: as peças internas ninguém chama pela API; as da tela, só logado (e cada
-- uma confere se é o dono).
revoke all on function public.tabelas_fora_dos_dados() from public, anon, authenticated;
revoke all on function public.tabelas_de_dados() from public, anon, authenticated;
revoke all on function public.restaurar_dados(jsonb) from public, anon, authenticated;
revoke all on function public.alteracoes_depois(timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.dependentes_do_lote(jsonb) from public, anon, authenticated;
revoke all on function public.descrever_contagem(jsonb) from public, anon, authenticated;
revoke all on function public.gravar_importacao(jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public.importar_dados(jsonb, text, boolean, text, integer) from public, anon;
revoke all on function public.desfazer_importacao(uuid) from public, anon;
revoke all on function public.exportar_dados() from public, anon;
grant execute on function public.importar_dados(jsonb, text, boolean, text, integer) to authenticated;
grant execute on function public.desfazer_importacao(uuid) to authenticated;
grant execute on function public.exportar_dados() to authenticated;
