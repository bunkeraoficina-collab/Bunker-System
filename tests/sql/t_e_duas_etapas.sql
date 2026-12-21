-- Frente E: com a verificação em duas etapas ligada, a sessão só com senha (aal1) fica sem
-- perfil no banco; depois do código (aal2) volta tudo. Sem verificação, nada muda.
\i tests/sql/_base.sql

select teste.como('dono@teste');
select teste.confere(public.eh_dono() and (select count(*) from public.clientes) = 1, 'sem verificação ligada: dono como antes');
reset role;

insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-00000000000d', 'unverified');
select teste.como('dono@teste');
select teste.confere(public.eh_dono(), 'cadastro começado e não confirmado não trava');
reset role;

update auth.mfa_factors set status = 'verified';
select set_config('request.jwt.claims', '{"aal":"aal1"}', false);
select teste.como('dono@teste');
select teste.confere(not public.eh_dono() and public.perfil_atual() is null and not public.eh_usuario_ativo(), 'só a senha (aal1): sem perfil');
select teste.confere((select count(*) from public.clientes) = 0, 'só a senha: não lê clientes');
do $$ begin perform public.exportar_dados(); raise exception 'devia recusar';
exception when insufficient_privilege then null; end $$;
select teste.confere(true, 'só a senha: não exporta');
reset role;

select set_config('request.jwt.claims', '{"aal":"aal2"}', false);
select teste.como('dono@teste');
select teste.confere(public.eh_dono() and (select count(*) from public.clientes) = 1, 'depois do código (aal2): dono de novo');
reset role;

-- Atendente sem verificação não é afetado mesmo com sessão aal1.
select set_config('request.jwt.claims', '{"aal":"aal1"}', false);
select teste.como('atendente@teste');
select teste.confere(public.perfil_atual() = 'atendente' and (select count(*) from public.clientes) = 1, 'atendente sem verificação: normal');
reset role;
