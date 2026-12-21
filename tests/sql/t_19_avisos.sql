-- Itens 19, 20 e 21: aviso aberto x confirmado, reserva da API por OS e ciclo, ciclo novo ao ficar pronta de novo.
\ir _base.sql
\set os '30000000-0000-0000-0000-000000000001'
select teste.como('dono@teste');
update public.ordens_servico set situacao = 'pronta' where id = :'os';
reset role;
select teste.confere((select pronta_em is not null from public.ordens_servico where id = :'os'), 'OS pronta ganha pronta_em');
create temp table ciclo1 as select pronta_em from public.ordens_servico where id = :'os';

-- 19: abrir o link registra "aberto"; a confirmação é outro registro.
select teste.como('atendente@teste');
insert into public.avisos_whatsapp (os_id, meio, situacao, telefone, mensagem, enviado_por)
values (:'os', 'link', 'aberto', '+5511987654321', 'oi', auth.uid());
reset role;
select teste.confere((select ciclo from public.avisos_whatsapp) = (select pronta_em from ciclo1), 'aviso fica no ciclo atual');
select teste.confere(not exists (select 1 from public.avisos_whatsapp where situacao in ('confirmado', 'enviado')), 'só abrir não conta como avisado');
-- A tela não grava "enviado" direto.
select teste.como('atendente@teste');
do $$ begin
  insert into public.avisos_whatsapp (os_id, meio, situacao, telefone, mensagem, enviado_por)
  values ('30000000-0000-0000-0000-000000000001', 'link', 'enviado', '+5511987654321', 'oi', auth.uid());
  raise exception 'passou';
exception when others then
  perform teste.confere(sqlerrm like '%row-level security%', 'gravar "enviado" pela tela é recusado');
end $$;
insert into public.avisos_whatsapp (os_id, meio, situacao, telefone, mensagem, enviado_por)
values (:'os', 'link', 'confirmado', '+5511987654321', 'oi', auth.uid());

-- 20: duas reservas da API para a mesma OS e ciclo: só uma passa.
insert into public.avisos_whatsapp (id, os_id, meio, situacao, telefone, mensagem, enviado_por)
values ('60000000-0000-0000-0000-000000000001', :'os', 'api', 'reservado', '+5511987654321', 'api', auth.uid());
do $$ begin
  insert into public.avisos_whatsapp (os_id, meio, situacao, telefone, mensagem, enviado_por)
  values ('30000000-0000-0000-0000-000000000001', 'api', 'reservado', '+5511987654321', 'api', auth.uid());
  raise exception 'passou';
exception when unique_violation then
  perform teste.confere(true, 'segunda reserva no mesmo ciclo recusada');
end $$;
-- Outro usuário não fecha a reserva de quem reservou.
select teste.como('dono@teste');
select teste.confere(not public.concluir_aviso_api('60000000-0000-0000-0000-000000000001', 'enviado'), 'outro usuário não conclui a reserva');
select teste.como('atendente@teste');
select teste.confere(public.concluir_aviso_api('60000000-0000-0000-0000-000000000001', 'incerto', 'sem resposta'), 'quem reservou marca incerto');
select teste.confere(not public.concluir_aviso_api('60000000-0000-0000-0000-000000000001', 'enviado'), 'reserva já fechada não muda de novo');
-- Incerto continua segurando: não reenvia sozinho.
do $$ begin
  insert into public.avisos_whatsapp (os_id, meio, situacao, telefone, mensagem, enviado_por)
  values ('30000000-0000-0000-0000-000000000001', 'api', 'reservado', '+5511987654321', 'api', auth.uid());
  raise exception 'passou';
exception when unique_violation then
  perform teste.confere(true, 'resultado incerto bloqueia novo envio automático');
end $$;
-- O dono libera apagando o registro incerto; aí uma nova reserva passa e um erro libera de novo.
select teste.como('dono@teste');
delete from public.avisos_whatsapp where id = '60000000-0000-0000-0000-000000000001';
select teste.como('atendente@teste');
insert into public.avisos_whatsapp (id, os_id, meio, situacao, telefone, mensagem, enviado_por)
values ('60000000-0000-0000-0000-000000000002', :'os', 'api', 'reservado', '+5511987654321', 'api', auth.uid());
select public.concluir_aviso_api('60000000-0000-0000-0000-000000000002', 'erro', 'recusado');
insert into public.avisos_whatsapp (id, os_id, meio, situacao, telefone, mensagem, enviado_por)
values ('60000000-0000-0000-0000-000000000003', :'os', 'api', 'reservado', '+5511987654321', 'api', auth.uid());
select teste.confere(public.concluir_aviso_api('60000000-0000-0000-0000-000000000003', 'enviado', null, 'wamid.1'), 'depois de erro, novo envio passa');

-- 21: volta para execução e fica pronta de novo: ciclo novo, o aviso antigo não vale.
select teste.como('dono@teste');
update public.ordens_servico set situacao = 'em_execucao' where id = :'os';
select pg_sleep(0.01);
update public.ordens_servico set situacao = 'pronta' where id = :'os';
reset role;
select teste.confere((select pronta_em from public.ordens_servico where id = :'os') > (select pronta_em from ciclo1), 'novo ciclo ao ficar pronta de novo');
select teste.confere(not exists (
  select 1 from public.avisos_whatsapp a join public.ordens_servico o on o.id = a.os_id
   where a.ciclo = o.pronta_em and a.situacao in ('confirmado', 'enviado')), 'aviso antigo não vale no ciclo novo');
select teste.como('atendente@teste');
insert into public.avisos_whatsapp (os_id, meio, situacao, telefone, mensagem, enviado_por)
values (:'os', 'api', 'reservado', '+5511987654321', 'api', auth.uid());
reset role;
select teste.confere(true, 'reserva da API passa no ciclo novo');
-- Pronta → entregue mantém o ciclo.
create temp table ciclo2 as select pronta_em from public.ordens_servico where id = :'os';
update public.ordens_servico set situacao = 'entregue' where id = :'os';
select teste.confere((select pronta_em from public.ordens_servico where id = :'os') = (select pronta_em from ciclo2), 'entregar não abre ciclo novo');
