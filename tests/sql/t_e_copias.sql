-- Frente E: cópia automática. Só o Worker (service_role) exporta sem login; dono registra
-- cópias e downloads; ninguém mais vê ou grava; registros ficam fora do Desfazer.
\i tests/sql/_base.sql
grant usage on schema public to service_role;
select set_config('request.jwt.claim.sub', '', false);

-- Worker (service_role) exporta e registra.
set role service_role;
create temp table ex as select public.exportar_dados_interno()::jsonb as j;
select public.registrar_copia_sistema('diaria', true, 'diarias/2026-12-21.zip', 1234, 2, '{"clientes":1}');
reset role;
select teste.confere((select (j -> 'tabelas' -> 'clientes' ->> 'total')::int = 1 and j ->> 'versao_banco' = '20261221000500'
  and (j -> 'tabelas') ? 'copias_seguranca' from ex), 'Worker exporta tudo, no mesmo formato da tela');
select teste.confere((select count(*) = 1 from public.copias_seguranca where ok and feita_por is null), 'cópia do Worker registrada');

-- Sem login (anon): nada.
set role anon;
do $$ begin perform public.exportar_dados_interno(); raise exception 'devia recusar';
exception when insufficient_privilege then null; end $$;
do $$ begin perform public.registrar_copia_sistema('diaria', true); raise exception 'devia recusar';
exception when insufficient_privilege then null; end $$;
do $$ begin perform public.registrar_copia('diaria', true); raise exception 'devia recusar';
exception when insufficient_privilege then null; end $$;
do $$ begin perform * from public.copias_seguranca; raise exception 'devia recusar';
exception when insufficient_privilege then null; end $$;
reset role;
select teste.confere(true, 'sem login não exporta, não registra e não lê');

-- Atendente: não exporta, não registra, não vê.
select teste.como('atendente@teste');
do $$ begin perform public.exportar_dados_interno(); raise exception 'devia recusar';
exception when insufficient_privilege then null; end $$;
do $$ begin perform public.exportar_dados(); raise exception 'devia recusar';
exception when insufficient_privilege then null; end $$;
do $$ begin perform public.registrar_copia('manual', true); raise exception 'devia recusar';
exception when insufficient_privilege then null; end $$;
do $$ begin insert into public.copias_baixadas (arquivo, origem) values ('x', 'copia'); raise exception 'devia recusar';
exception when insufficient_privilege then null; end $$;
select teste.confere((select count(*) = 0 from public.copias_seguranca), 'atendente não vê as cópias');
reset role;
select teste.confere(true, 'atendente não exporta, não registra cópia nem download');

-- Dono: exporta pela tela, registra cópia (com falha) e download em seu nome.
select teste.como('dono@teste');
select teste.confere((select (public.exportar_dados()::jsonb -> 'tabelas') ? 'copias_baixadas'), 'dono exporta pela tela');
select public.registrar_copia('manual', false, null, null, null, null, 'Armazenamento não ligado');
insert into public.copias_baixadas (arquivo, origem) values ('diarias/2026-12-21.zip', 'copia');
do $$ begin
  insert into public.copias_baixadas (arquivo, origem, baixada_por) values ('x', 'copia', '00000000-0000-0000-0000-00000000000a');
  raise exception 'devia recusar';
exception when insufficient_privilege then null; end $$;
do $$ begin delete from public.copias_seguranca; raise exception 'devia recusar';
exception when insufficient_privilege then null; end $$;
select teste.confere((select count(*) = 2 from public.copias_seguranca), 'dono vê as cópias');
select teste.confere((select feita_por = '00000000-0000-0000-0000-00000000000d' from public.copias_seguranca where tipo = 'manual'), 'cópia manual guarda quem fez');
reset role;
select teste.confere((select count(*) = 1 from public.copias_baixadas where baixada_por = '00000000-0000-0000-0000-00000000000d'),
  'download registrado em nome de quem baixou (não dá para registrar em nome de outro nem apagar registro)');

select teste.confere(not ('copias_seguranca' = any (public.tabelas_de_dados())) and not ('copias_baixadas' = any (public.tabelas_de_dados())),
  'registros de cópia ficam fora do Sobrescrever/Desfazer');
