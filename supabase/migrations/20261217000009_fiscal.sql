-- Fase 5 (estrutura): notas fiscais. A emissão automática (NF-e, NFC-e, NFS-e) entra quando
-- o contador definir regime e emissor; até lá dá para registrar a nota emitida por fora.

insert into public.configuracoes (chave, valor, descricao) values
  ('fiscal', '{"provedor": "manual", "ambiente": "homologacao"}'::jsonb, 'Dados fiscais da oficina e emissor de notas')
on conflict (chave) do nothing;

create table public.notas_fiscais (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('nfse', 'nfe', 'nfce')),
  situacao text not null default 'autorizada' check (situacao in ('rascunho', 'processando', 'autorizada', 'rejeitada', 'cancelada')),
  os_id uuid references public.ordens_servico (id) on delete set null,
  venda_id uuid references public.vendas (id) on delete set null,
  cliente_id uuid references public.clientes (id) on delete set null,
  numero text,
  serie text,
  chave text,
  valor numeric(12, 2) not null default 0 check (valor >= 0),
  emitida_em date not null default (now() at time zone 'America/Sao_Paulo')::date,
  link_pdf text,
  link_xml text,
  provedor text not null default 'manual',
  referencia text unique, -- id da nota no emissor (para consultar o status)
  mensagem text,          -- retorno do emissor (ex.: motivo da rejeição)
  dados jsonb,            -- o que foi enviado ao emissor
  criado_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (link_pdf is null or link_pdf ~ '^https://'),
  check (link_xml is null or link_xml ~ '^https://')
);
create index notas_fiscais_os_idx on public.notas_fiscais (os_id);
create index notas_fiscais_venda_idx on public.notas_fiscais (venda_id);

create trigger notas_fiscais_atualizado_em before update on public.notas_fiscais for each row execute function public.tocar_atualizado_em();
create trigger notas_fiscais_historico after insert or update or delete on public.notas_fiscais for each row execute function public.registrar_alteracao();
alter table public.notas_fiscais enable row level security;

create policy "balcao ve notas" on public.notas_fiscais for select to authenticated using (public.eh_balcao());
create policy "balcao registra notas" on public.notas_fiscais for insert to authenticated with check (public.eh_balcao());
create policy "balcao altera notas" on public.notas_fiscais for update to authenticated using (public.eh_balcao()) with check (public.eh_balcao());
create policy "dono apaga notas" on public.notas_fiscais for delete to authenticated using (public.eh_dono());
