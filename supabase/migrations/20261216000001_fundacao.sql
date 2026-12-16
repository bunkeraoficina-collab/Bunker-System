-- Bunker System — Fase 0 (fundação)
-- Usuários com perfis, configurações da oficina e histórico de alterações.

-- ---------------------------------------------------------------------------
-- Perfis
-- ---------------------------------------------------------------------------
create type public.perfil as enum ('dono', 'atendente', 'mecanico');

create table public.usuarios (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null,
  email text not null,
  perfil public.perfil not null default 'atendente',
  comissao_percentual numeric(5, 2) not null default 0
    check (comissao_percentual >= 0 and comissao_percentual <= 100),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on table public.usuarios is 'Pessoas que acessam o sistema. O primeiro cadastrado vira dono.';

-- Perfil de quem está logado (null se não estiver ativo).
create or replace function public.perfil_atual()
returns public.perfil
language sql
stable
security definer
set search_path = ''
as $$
  select u.perfil
  from public.usuarios u
  where u.id = auth.uid() and u.ativo
$$;

create or replace function public.eh_dono()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.perfil_atual() = 'dono', false)
$$;

create or replace function public.eh_usuario_ativo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.perfil_atual() is not null
$$;

-- Ao criar uma conta no Supabase Auth, cria a linha em usuarios.
-- A primeira conta da oficina vira dono; as outras entram como atendente
-- (ou com o perfil enviado pelo dono na criação).
create or replace function public.criar_usuario_do_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_perfil public.perfil;
begin
  if not exists (select 1 from public.usuarios) then
    v_perfil := 'dono';
  else
    v_perfil := coalesce(
      nullif(new.raw_user_meta_data ->> 'perfil', '')::public.perfil,
      'atendente'
    );
  end if;

  insert into public.usuarios (id, nome, email, perfil)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), split_part(new.email, '@', 1)),
    new.email,
    v_perfil
  );
  return new;
end;
$$;

create trigger ao_criar_conta
  after insert on auth.users
  for each row execute function public.criar_usuario_do_auth();

-- Atualiza atualizado_em em qualquer tabela que tenha a coluna.
create or replace function public.tocar_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger usuarios_atualizado_em
  before update on public.usuarios
  for each row execute function public.tocar_atualizado_em();

-- Nunca deixar a oficina sem nenhum dono ativo.
create or replace function public.garantir_um_dono()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.usuarios where perfil = 'dono' and ativo
  ) then
    raise exception 'A oficina precisa ter pelo menos um dono ativo.';
  end if;
  return null;
end;
$$;

create constraint trigger usuarios_garantir_dono
  after update or delete on public.usuarios
  deferrable initially deferred
  for each row execute function public.garantir_um_dono();

alter table public.usuarios enable row level security;

create policy "usuarios ativos veem a equipe"
  on public.usuarios for select
  to authenticated
  using (public.eh_usuario_ativo() or id = auth.uid());

create policy "dono altera usuarios"
  on public.usuarios for update
  to authenticated
  using (public.eh_dono())
  with check (public.eh_dono());

-- ---------------------------------------------------------------------------
-- Configurações da oficina (chave → valor)
-- ---------------------------------------------------------------------------
create table public.configuracoes (
  chave text primary key,
  valor jsonb not null,
  descricao text,
  atualizado_em timestamptz not null default now()
);

create trigger configuracoes_atualizado_em
  before update on public.configuracoes
  for each row execute function public.tocar_atualizado_em();

insert into public.configuracoes (chave, valor, descricao) values
  ('nome_oficina', '"Bunker"', 'Nome que aparece nas telas e nos documentos'),
  ('checklist_entrada_ativo', 'false', 'Mostra o checklist de entrada (km, combustível, avarias) ao abrir uma OS'),
  ('fotos_os_ativo', 'false', 'Permite anexar fotos na OS (opcional)');

alter table public.configuracoes enable row level security;

create policy "usuarios ativos leem configuracoes"
  on public.configuracoes for select
  to authenticated
  using (public.eh_usuario_ativo());

create policy "dono altera configuracoes"
  on public.configuracoes for update
  to authenticated
  using (public.eh_dono())
  with check (public.eh_dono());

-- ---------------------------------------------------------------------------
-- Histórico de alterações (quem mudou o quê e quando)
-- ---------------------------------------------------------------------------
create table public.historico_alteracoes (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro_id text,
  acao text not null check (acao in ('criou', 'alterou', 'apagou')),
  campos_alterados text[],
  dados_antes jsonb,
  dados_depois jsonb,
  usuario_id uuid references public.usuarios (id) on delete set null,
  usuario_nome text,
  criado_em timestamptz not null default now()
);

create index historico_alteracoes_criado_em_idx on public.historico_alteracoes (criado_em desc);
create index historico_alteracoes_tabela_idx on public.historico_alteracoes (tabela, registro_id);

comment on table public.historico_alteracoes is
  'Preenchida só por gatilho. Para auditar uma tabela nova: create trigger <t>_historico after insert or update or delete on public.<t> for each row execute function public.registrar_alteracao();';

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
    v_antes := to_jsonb(old) - 'atualizado_em';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_depois := to_jsonb(new) - 'atualizado_em';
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

create trigger usuarios_historico
  after insert or update or delete on public.usuarios
  for each row execute function public.registrar_alteracao();

create trigger configuracoes_historico
  after insert or update or delete on public.configuracoes
  for each row execute function public.registrar_alteracao();

alter table public.historico_alteracoes enable row level security;

create policy "dono le historico"
  on public.historico_alteracoes for select
  to authenticated
  using (public.eh_dono());

-- Funções auxiliares não devem ser chamadas por visitantes sem login.
revoke execute on function public.perfil_atual() from anon, public;
revoke execute on function public.eh_dono() from anon, public;
revoke execute on function public.eh_usuario_ativo() from anon, public;
revoke execute on function public.criar_usuario_do_auth() from anon, authenticated, public;
revoke execute on function public.garantir_um_dono() from anon, authenticated, public;
revoke execute on function public.registrar_alteracao() from anon, authenticated, public;
grant execute on function public.perfil_atual() to authenticated;
grant execute on function public.eh_dono() to authenticated;
grant execute on function public.eh_usuario_ativo() to authenticated;
