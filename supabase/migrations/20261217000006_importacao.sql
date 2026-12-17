-- Fase 2: importação da planilha. Cada importação ganha um id para dar para desfazer.
alter table public.lancamentos add column importacao_id uuid;
create index lancamentos_importacao_idx on public.lancamentos (importacao_id) where importacao_id is not null;
