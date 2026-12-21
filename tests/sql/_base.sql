-- Dados comuns dos testes: três usuários (dono, atendente, mecânico), cliente, moto, OS e uma peça.
\set QUIET on
create extension if not exists dblink;
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  ('00000000-0000-0000-0000-00000000000d', 'dono@teste', '{"nome":"Dono"}', '{}');
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'atendente@teste', '{"nome":"Atendente"}', '{"perfil":"atendente","criado_pelo_dono":true}'),
  ('00000000-0000-0000-0000-00000000000e', 'mecanico@teste', '{"nome":"Mecânico"}', '{"perfil":"mecanico","criado_pelo_dono":true}');
insert into public.clientes (id, nome, telefone) values ('10000000-0000-0000-0000-000000000001', 'Cliente Teste', '11987654321');
insert into public.motos (id, cliente_id, placa, modelo) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'ABC1D23', 'CG 160');
insert into public.ordens_servico (id, cliente_id, moto_id) values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001');
insert into public.produtos (id, descricao, preco_venda) values ('40000000-0000-0000-0000-000000000001', 'Pastilha de freio', 100);

-- Funções de apoio: entrar como um usuário e conferir resultados.
create schema teste;
grant usage on schema teste to authenticated, anon;
create or replace function teste.como(p_email text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', (select id::text from auth.users where email = p_email), false);
  execute 'set role authenticated';
end $$;
create or replace function teste.confere(p_ok boolean, p_texto text) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FALHOU: %', p_texto; end if;
  raise notice 'ok: %', p_texto;
end $$;

grant execute on all functions in schema teste to authenticated, anon;
