-- Frente E (21/12/2026): cópia automática diária fora do banco (Cloudflare R2).
--
-- O Worker da Cloudflare roda todo dia de madrugada, gera a mesma exportação completa da
-- tela e guarda o ZIP no R2. O Worker entra com a chave secreta do Supabase (service_role,
-- que já existe no Worker para criar usuários), sem login de ninguém. Aqui ficam:
--   * exportar_dados_interno(): a exportação, aberta só para service_role; a da tela
--     (exportar_dados) continua conferindo se é o dono e chama a mesma;
--   * copias_seguranca: registro de cada cópia (deu certo ou falhou, contagem por tabela);
--   * copias_baixadas: quem baixou qual cópia e quando.

-- ---------------------------------------------------------------------------
-- Registro das cópias e dos downloads
-- ---------------------------------------------------------------------------
create table if not exists public.copias_seguranca (
  id uuid primary key default gen_random_uuid(),
  criada_em timestamptz not null default now(),
  tipo text not null check (tipo in ('diaria', 'mensal', 'antes_importacao', 'manual')),
  ok boolean not null,
  arquivo text,
  bytes bigint,
  versao_formato integer,
  tabelas jsonb,
  erro text,
  feita_por uuid references public.usuarios (id) on delete set null
);
create index if not exists copias_seguranca_criada_em on public.copias_seguranca (criada_em desc);
create trigger copias_seguranca_historico after insert or update or delete on public.copias_seguranca
  for each row execute function public.registrar_alteracao();
alter table public.copias_seguranca enable row level security;
create policy "dono ve copias" on public.copias_seguranca for select to authenticated using (public.eh_dono());
-- Sem insert/update/delete pela API: só registrar_copia grava.

create table if not exists public.copias_baixadas (
  id uuid primary key default gen_random_uuid(),
  baixada_em timestamptz not null default now(),
  arquivo text not null,
  origem text not null check (origem in ('copia', 'exportacao')),
  baixada_por uuid references public.usuarios (id) on delete set null default auth.uid()
);
create index if not exists copias_baixadas_baixada_em on public.copias_baixadas (baixada_em desc);
create trigger copias_baixadas_historico after insert or update or delete on public.copias_baixadas
  for each row execute function public.registrar_alteracao();
alter table public.copias_baixadas enable row level security;
create policy "dono ve downloads" on public.copias_baixadas for select to authenticated using (public.eh_dono());
create policy "dono registra o proprio download" on public.copias_baixadas for insert to authenticated
  with check (public.eh_dono() and baixada_por = auth.uid());

revoke all on public.copias_seguranca from anon;
revoke all on public.copias_baixadas from anon;
revoke insert, update, delete on public.copias_seguranca from authenticated;
revoke update, delete on public.copias_baixadas from authenticated;

-- Registros de sistema: não entram no Sobrescrever nem no Desfazer da importação.
create or replace function public.tabelas_fora_dos_dados()
returns text[] language sql immutable set search_path = ''
as $$
  select array['usuarios', 'configuracoes', 'historico_alteracoes', 'contas', 'caixas', 'importacoes_dados',
               'copias_seguranca', 'copias_baixadas']
$$;

-- Registra uma cópia (certa ou com falha). registrar_copia: dono logado (cópia manual e
-- antes da importação). registrar_copia_sistema: o Worker (service_role), cópia diária.
create or replace function public.registrar_copia_sistema(
  p_tipo text, p_ok boolean, p_arquivo text default null, p_bytes bigint default null,
  p_versao_formato integer default null, p_tabelas jsonb default null, p_erro text default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  insert into public.copias_seguranca (tipo, ok, arquivo, bytes, versao_formato, tabelas, erro, feita_por)
  values (p_tipo, p_ok, left(p_arquivo, 200), p_bytes, p_versao_formato, p_tabelas, left(p_erro, 1000), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.registrar_copia(
  p_tipo text, p_ok boolean, p_arquivo text default null, p_bytes bigint default null,
  p_versao_formato integer default null, p_tabelas jsonb default null, p_erro text default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
begin
  if not public.eh_dono() then
    raise exception 'Só o dono registra cópias.' using errcode = '42501';
  end if;
  return public.registrar_copia_sistema(p_tipo, p_ok, p_arquivo, p_bytes, p_versao_formato, p_tabelas, p_erro);
end;
$$;

-- ---------------------------------------------------------------------------
-- Exportação: a mesma para a tela (dono) e para o Worker (service_role)
-- ---------------------------------------------------------------------------
-- O corpo da antiga exportar_dados() vira exportar_dados_interno(), sem conferência de quem
-- chama, aberta só para service_role. A da tela confere se é o dono e chama o interno.
create or replace function public.exportar_dados_interno()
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

  return format('{"versao_formato":2,"versao_banco":"20261221000500","gerado_em":%s,"tabelas":%s,"somas":%s,"linhas":{%s}}',
    to_json(now()), r,
    jsonb_build_object(
      'os_total_liquido', (select coalesce(sum(total_liquido), 0) from public.ordens_servico),
      'lancamentos_entrada', (select coalesce(sum(valor), 0) from public.lancamentos where tipo = 'entrada'),
      'lancamentos_saida', (select coalesce(sum(valor), 0) from public.lancamentos where tipo = 'saida'),
      'estoque_pecas', (select coalesce(sum(estoque_atual), 0) from public.produtos)),
    array_to_string(partes, ','))::json;
end;
$$;

create or replace function public.exportar_dados()
returns json language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.eh_dono() then
    raise exception 'Só o dono exporta os dados.' using errcode = '42501';
  end if;
  return public.exportar_dados_interno();
end;
$$;

-- Permissões
revoke all on function public.exportar_dados_interno() from public, anon, authenticated;
revoke all on function public.registrar_copia_sistema(text, boolean, text, bigint, integer, jsonb, text) from public, anon, authenticated;
revoke all on function public.registrar_copia(text, boolean, text, bigint, integer, jsonb, text) from public, anon;
grant execute on function public.exportar_dados_interno() to service_role;
grant execute on function public.registrar_copia_sistema(text, boolean, text, bigint, integer, jsonb, text) to service_role;
grant execute on function public.registrar_copia(text, boolean, text, bigint, integer, jsonb, text) to authenticated;
