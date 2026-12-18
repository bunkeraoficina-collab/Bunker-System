-- Cliente: data de nascimento e registro de quando foi avisado da consulta de CPF.
-- A consulta só roda com o aviso marcado; aqui fica guardado quando e por quem.

alter table public.clientes
  add column data_nascimento date check (data_nascimento is null or data_nascimento > date '1900-01-01'),
  add column cpf_aviso_em timestamptz,                                              -- quando o cliente foi avisado da consulta
  add column cpf_aviso_por uuid references public.usuarios (id) on delete set null, -- quem avisou
  add column cpf_consultado_em timestamptz,                                         -- última consulta feita
  add column cpf_situacao text;                                                     -- situação na Receita (REGULAR, SUSPENSA...)
