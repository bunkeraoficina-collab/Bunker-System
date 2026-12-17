-- Dados da oficina e texto de garantia que saem na impressão da OS (editáveis em Configurações).
insert into public.configuracoes (chave, valor, descricao) values
  ('dados_oficina', '""'::jsonb, 'Endereço, telefone e CNPJ no topo da OS impressa'),
  ('termos_os', '"Serviços com garantia conforme o Código de Defesa do Consumidor."'::jsonb, 'Texto de garantia no rodapé da OS impressa')
on conflict (chave) do nothing;
