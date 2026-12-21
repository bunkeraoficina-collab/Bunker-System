-- Frente A (itens 25, 26 e 27 da auditoria): prévia sem efeito na numeração, Sobrescrever
-- travado e mostrando o que some, Desfazer que não apaga trabalho feito depois.
\i tests/sql/_base.sql

create or replace function teste.dados() returns jsonb language sql as $$ select '{
  "clientes": [{"ext": "c1", "nome": "Importado Um", "cpf_cnpj": "123.456.789-09"}],
  "motos": [{"ext": "m1", "cliente_ext": "c1", "placa": "XYZ9A88", "modelo": "Fazer"}],
  "fornecedores": [], "produtos": [], "servicos": [], "maquinas": [],
  "os": [{"ext": "o1", "moto_ext": "m1", "numero": 500, "situacao": "entregue", "aberta_em": "2026-01-10T10:00:00Z",
          "itens": [{"tipo": "servico", "descricao": "Revisão", "quantidade": 1, "valor_unitario": 200, "situacao": "aprovado"}]}],
  "lancamentos": [{"tipo": "entrada", "descricao": "OS #500", "valor": 200, "forma": "dinheiro", "vencimento": "2026-01-11",
                   "pago_em": "2026-01-11", "os_ext": "o1", "cliente_ext": "c1", "categoria": "Serviços (OS)",
                   "observacoes": "Importado do OficinaSystem (pagamento 1 da conta a receber 1)"}]
}'::jsonb $$;

-- Estado das três numerações (valor e "já usado").
create or replace function teste.seqs() returns text language plpgsql as $$
declare t text; r text := ''; v record;
begin
  foreach t in array array['ordens_servico', 'compras', 'vendas'] loop
    execute format('select last_value, is_called from %s', pg_get_serial_sequence('public.' || t, 'numero')) into v;
    r := r || t || '=' || v.last_value || '/' || v.is_called || ' ';
  end loop;
  return r;
end $$;
create or replace function teste.total(p text) returns bigint language plpgsql as $$
declare n bigint; begin execute format('select count(*) from public.%I', p) into n; return n; end $$;
grant execute on all functions in schema teste to authenticated;

-- Uma agenda na base (o arquivo não traz agenda: o Sobrescrever tem que mostrar que ela some).
insert into public.agendamentos (nome, cliente_id, moto_id, inicio, servico)
values ('Cliente Teste', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', now() + interval '1 day', 'Revisão');

-- 25: prévia (nos dois modos) não muda a numeração nem grava nada -------------------------
create temp table antes as select teste.seqs() as s, teste.total('clientes') as c, teste.total('ordens_servico') as o;
select teste.como('dono@teste');
select teste.confere((public.importar_dados(teste.dados(), 'adicionar', false) -> 'os' ->> 'novos')::int = 1, 'prévia Adicionar conta 1 OS nova');
select teste.confere((public.importar_dados(teste.dados(), 'sobrescrever', false) -> 'somem' ->> 'agendamentos')::int = 1, 'prévia Sobrescrever mostra que a agenda some');
select teste.confere((public.importar_dados(teste.dados(), 'sobrescrever', false) -> 'somem' ->> 'ordens_servico')::int = 1, 'prévia Sobrescrever mostra quantas OS somem');
reset role;
select teste.confere((select s from antes) = teste.seqs(), 'prévia não mexe nas numerações: ' || teste.seqs());
select teste.confere((select c from antes) = teste.total('clientes') and (select o from antes) = teste.total('ordens_servico'), 'prévia não grava nada');
select teste.confere(not exists (select 1 from public.importacoes_dados), 'prévia não registra importação');

-- 27: Sobrescrever travado -----------------------------------------------------------------
select teste.como('dono@teste');
do $$ begin
  perform public.importar_dados(teste.dados(), 'sobrescrever', true, 'x.zip', 3);
  raise exception 'devia recusar';
exception when others then
  perform teste.confere(sqlerrm like 'Sobrescrever bloqueado: 3 linha(s)%', 'Sobrescrever recusado com linhas rejeitadas');
end $$;
do $$ begin
  perform public.importar_dados(teste.dados() || '{"clientes": []}', 'sobrescrever', false);
  raise exception 'devia recusar';
exception when others then
  perform teste.confere(sqlerrm like 'Sobrescrever bloqueado: o arquivo não traz nenhum cliente%', 'Sobrescrever recusado sem clientes');
end $$;
reset role;
select teste.confere(teste.total('agendamentos') = 1 and teste.total('clientes') = 1, 'base intacta depois das recusas');

-- 26: Adicionar + recebimento feito depois -> Desfazer bloqueia e preserva o pagamento --------
select teste.como('dono@teste');
create temp table imp1 as select (public.importar_dados(teste.dados(), 'adicionar', true, 'a.zip') ->> 'id')::uuid as id;
reset role;
select teste.confere(teste.seqs() like 'ordens_servico=500/t%', 'aplicar acerta a numeração das OS (500)');
-- Recebimento novo numa OS importada, feito depois (outra transação: now() maior).
insert into public.lancamentos (id, tipo, descricao, valor, forma, vencimento, pago_em, os_id)
select '50000000-0000-0000-0000-000000000001', 'entrada', 'Recebimento depois', 50, 'pix', current_date, current_date, id
  from public.ordens_servico where numero = 500;
-- Trabalho sem relação com a importação, também depois.
insert into public.clientes (id, nome) values ('10000000-0000-0000-0000-000000000099', 'Cliente novo depois');

select teste.como('dono@teste');
do $$ begin
  perform public.desfazer_importacao((select id from imp1));
  raise exception 'devia recusar';
exception when others then
  perform teste.confere(sqlerrm like 'Desfazer bloqueado: há registros feitos depois%lancamentos: 1%', 'Desfazer bloqueado pelo recebimento feito depois: ' || sqlerrm);
end $$;
reset role;
select teste.confere(exists (select 1 from public.lancamentos where id = '50000000-0000-0000-0000-000000000001'), 'recebimento preservado');

-- Sem o recebimento, o Desfazer apaga só o lote e mantém o cliente criado depois.
delete from public.lancamentos where id = '50000000-0000-0000-0000-000000000001';
select teste.como('dono@teste');
select public.desfazer_importacao((select id from imp1));
reset role;
select teste.confere(not exists (select 1 from public.clientes where nome = 'Importado Um'), 'Desfazer por lote tira o cliente importado');
select teste.confere(not exists (select 1 from public.ordens_servico where numero = 500), 'Desfazer por lote tira a OS importada');
select teste.confere(not exists (select 1 from public.lancamentos where origem = 'importacao'), 'Desfazer por lote tira o lançamento importado');
select teste.confere(exists (select 1 from public.clientes where nome = 'Cliente novo depois'), 'cliente criado depois continua');
select teste.confere(teste.total('agendamentos') = 1 and exists (select 1 from public.clientes where nome = 'Cliente Teste'), 'base de antes continua');

-- Adicionar + alteração num registro importado -> bloqueia.
select teste.como('dono@teste');
create temp table imp2 as select (public.importar_dados(teste.dados(), 'adicionar', true, 'b.zip') ->> 'id')::uuid as id;
reset role;
update public.clientes set telefone = '11999990000' where nome = 'Importado Um';
select teste.como('dono@teste');
do $$ begin
  perform public.desfazer_importacao((select id from imp2));
  raise exception 'devia recusar';
exception when others then
  perform teste.confere(sqlerrm like 'Desfazer bloqueado: registros desta importação foram alterados depois%clientes: 1%', 'Desfazer bloqueado por cliente importado alterado depois');
end $$;
-- Adicionar de novo o mesmo arquivo: nada novo (inclusive o lançamento).
select teste.confere((select sum((v ->> 'novos')::int) from jsonb_each(public.importar_dados(teste.dados(), 'adicionar', false) - 'previa' - 'somem') e(k, v)) = 0,
                     'Adicionar o mesmo arquivo de novo: zero novos');
-- Referência antiga do lançamento (sem a nota do desconto) também é reconhecida.
select teste.confere((public.importar_dados(jsonb_set(teste.dados(), '{lancamentos,0,observacoes}',
  '"Importado do OficinaSystem (pagamento 1 da conta a receber 1); desconto de R$ 10.00 já no total da OS"'), 'adicionar', false)
  -> 'lancamentos' ->> 'novos')::int = 0, 'lançamento já importado com texto antigo não duplica');
reset role;

-- Sobrescrever + qualquer alteração depois -> Desfazer bloqueia; sem alteração, volta tudo.
update public.importacoes_dados set desfeita_em = now() where id = (select id from imp2); -- tira imp2 do caminho
select teste.como('dono@teste');
create temp table imp3 as select (public.importar_dados(teste.dados(), 'sobrescrever', true, 'c.zip') ->> 'id')::uuid as id;
reset role;
select teste.confere(teste.total('agendamentos') = 0 and teste.total('clientes') = 1, 'Sobrescrever trocou a base');
insert into public.clientes (nome) values ('Atendimento durante a virada');
select teste.como('dono@teste');
do $$ begin
  perform public.desfazer_importacao((select id from imp3));
  raise exception 'devia recusar';
exception when others then
  perform teste.confere(sqlerrm like 'Desfazer bloqueado: houve alterações depois%clientes: 1%', 'Desfazer de Sobrescrever bloqueado com trabalho posterior');
end $$;
reset role;
select teste.confere(exists (select 1 from public.clientes where nome = 'Atendimento durante a virada'), 'trabalho posterior preservado');
delete from public.clientes where nome = 'Atendimento durante a virada';
-- O delete também é alteração posterior: continua bloqueado (o histórico registrou).
select teste.como('dono@teste');
do $$ begin
  perform public.desfazer_importacao((select id from imp3));
  raise exception 'devia recusar';
exception when others then
  perform teste.confere(sqlerrm like 'Desfazer bloqueado: houve alterações depois%', 'apagar depois também bloqueia');
end $$;
reset role;
-- Sem nada depois: volta a base de antes.
delete from public.historico_alteracoes where criado_em > (select criado_em from public.importacoes_dados where id = (select id from imp3));
select teste.como('dono@teste');
select public.desfazer_importacao((select id from imp3));
reset role;
select teste.confere(teste.total('agendamentos') = 1 and exists (select 1 from public.clientes where nome = 'Cliente Teste'), 'Desfazer de Sobrescrever volta a base');

-- Só o dono.
select teste.como('atendente@teste');
do $$ begin
  perform public.importar_dados(teste.dados(), 'adicionar', false);
  raise exception 'devia recusar';
exception when others then
  perform teste.confere(sqlerrm like 'Só o dono%', 'atendente não importa');
end $$;
reset role;
