-- Item 18: a mesma nota registrada à mão duas vezes é recusada; séries diferentes podem repetir número.
\ir _base.sql
select teste.como('atendente@teste');
insert into public.notas_fiscais (tipo, numero, serie, chave, valor) values ('nfe', '123', '1', '35261212345678000199550010000001231000001234', 100);
do $$ begin
  insert into public.notas_fiscais (tipo, numero, serie, valor) values ('nfe', '123', '1', 100);
  raise exception 'passou';
exception when unique_violation then perform teste.confere(true, 'mesmo tipo, série e número recusado');
end $$;
do $$ begin
  insert into public.notas_fiscais (tipo, numero, serie, chave, valor) values ('nfce', '999', '9', '35261212345678000199550010000001231000001234', 100);
  raise exception 'passou';
exception when unique_violation then perform teste.confere(true, 'mesma chave de acesso recusada');
end $$;
insert into public.notas_fiscais (tipo, numero, serie, valor) values ('nfe', '123', '2', 100);
select teste.confere(true, 'mesmo número em outra série é aceito');
insert into public.notas_fiscais (tipo, numero, valor) values ('nfse', '123', 100);
select teste.confere(true, 'mesmo número em outro tipo é aceito');
update public.notas_fiscais set situacao = 'cancelada' where tipo = 'nfse';
insert into public.notas_fiscais (tipo, numero, valor) values ('nfse', '123', 100);
select teste.confere(true, 'nota cancelada pode ser registrada de novo');
