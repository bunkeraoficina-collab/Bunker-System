export type Perfil = "dono" | "atendente" | "mecanico";

export const NOMES_PERFIL: Record<Perfil, string> = {
  dono: "Dono",
  atendente: "Atendente",
  mecanico: "Mecânico",
};

export type Usuario = {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  comissao_percentual: number;
  ativo: boolean;
  criado_em: string;
};

export type Alteracao = {
  id: number;
  tabela: string;
  registro_id: string | null;
  acao: "criou" | "alterou" | "apagou";
  campos_alterados: string[] | null;
  dados_antes: Record<string, unknown> | null;
  dados_depois: Record<string, unknown> | null;
  usuario_nome: string | null;
  criado_em: string;
};

export type Cliente = {
  id: string;
  nome: string;
  cpf_cnpj: string | null;
  data_nascimento: string | null;
  cpf_aviso_em: string | null;
  cpf_consultado_em: string | null;
  cpf_situacao: string | null;
  ativo?: boolean;
  como_conheceu?: string | null;
  indicado_por?: string | null;
  aceita_avisos_whatsapp?: boolean;
  telefone: string | null;
  email: string | null;
  endereco: string | null;
  observacoes: string | null;
  criado_em: string;
};

export type Moto = {
  id: string;
  cliente_id: string;
  placa: string;
  marca: string | null;
  modelo: string;
  ano: number | null;
  cor: string | null;
  cilindrada: number | null;
  chassi: string | null;
  km_atual: number | null;
  observacoes: string | null;
};

export type Produto = {
  id: string;
  codigo: string | null;
  descricao: string;
  marca: string | null;
  custo: number;
  preco_venda: number;
  preco_balcao?: number | null;
  localizacao?: string | null;
  codigos_similares?: string | null;
  aplicacao_motos?: string | null;
  estoque_atual: number;
  estoque_minimo: number;
  ativo: boolean;
};

export type Servico = {
  id: string;
  descricao: string;
  preco: number;
  tempo_estimado_min: number | null;
  terceiro?: boolean;
  vida_util_km?: number | null;
  vida_util_meses?: number | null;
  modelo_moto?: string | null;
  ativo: boolean;
};

export type SituacaoOS =
  | "orcamento"
  | "aguardando_aprovacao"
  | "aprovada"
  | "em_execucao"
  | "aguardando_peca"
  | "pronta"
  | "entregue"
  | "cancelada";

export type OrdemServico = {
  id: string;
  numero: number;
  situacao: SituacaoOS;
  cliente_id: string;
  moto_id: string;
  mecanico_id: string | null;
  km_entrada: number | null;
  defeito_relatado: string | null;
  diagnostico: string | null;
  observacoes: string | null;
  km_saida?: number | null;
  observacao_interna?: string | null;
  previsao: string | null;
  aberta_em: string;
  /** Quando a OS ficou pronta pela última vez (início do ciclo do aviso no WhatsApp). */
  pronta_em?: string | null;
  finalizada_em: string | null;
  desconto: number;
  total_bruto: number;
  total_liquido: number;
  token_publico: string;
  checklist: Checklist | null;
  resposta_cliente: "aprovou" | "recusou" | null;
  respondido_em: string | null;
  respondido_por: string | null;
  garantia_dias?: number | null;
  garantia_de?: string | null;
};

/** Checklist de entrada: estado de cada item, combustível e observação. */
export type Checklist = {
  itens: Record<string, "ok" | "avaria" | "na">;
  combustivel?: string;
  observacao?: string;
};

export type ItemOS = {
  id: string;
  os_id: string;
  tipo: "peca" | "servico";
  produto_id: string | null;
  servico_id: string | null;
  descricao: string;
  quantidade: number;
  valor_unitario: number;
  mecanico_id: string | null;
  situacao: "aprovado" | "recusado";
};

/** OS com cliente, moto e mecânico já juntos (para listas e quadro). */
export type OSResumo = OrdemServico & {
  clientes: Pick<Cliente, "nome" | "telefone"> | null;
  motos: Pick<Moto, "placa" | "modelo" | "marca"> | null;
  mecanico: Pick<Usuario, "nome"> | null;
};

export type Resultado = { ok?: string; erro?: string };

export type FormaPagamento = "dinheiro" | "pix" | "debito" | "credito" | "boleto" | "transferencia" | "outro";

export type Conta = { id: string; nome: string; tipo: string; formas: FormaPagamento[]; saldo_inicial: number; ativo: boolean };
export type Categoria = { id: string; nome: string; tipo: "entrada" | "saida"; ativo: boolean };
export type Fornecedor = {
  id: string;
  nome: string;
  cnpj: string | null;
  telefone: string | null;
  email: string | null;
  contato: string | null;
  observacoes: string | null;
  ativo: boolean;
};

export type Caixa = {
  id: string;
  aberto_em: string;
  aberto_por: string | null;
  saldo_inicial: number;
  fechado_em: string | null;
  fechado_por: string | null;
  saldo_contado: number | null;
  observacoes: string | null;
};

export type Lancamento = {
  id: string;
  tipo: "entrada" | "saida";
  descricao: string;
  valor: number;
  categoria_id: string | null;
  conta_id: string | null;
  forma: FormaPagamento | null;
  vencimento: string;
  pago_em: string | null;
  os_id: string | null;
  cliente_id: string | null;
  fornecedor_id: string | null;
  caixa_id: string | null;
  fixo_id: string | null;
  parcela: number | null;
  parcelas: number | null;
  maquina_id?: string | null;
  bandeira?: string | null;
  taxa_cartao?: number;
  juros?: number;
  desconto?: number;
  /** Estorno: saída ligada ao recebimento original (não apaga o original). */
  estorno_de?: string | null;
  motivo_estorno?: string | null;
  chave_recebimento?: string | null;
  observacoes: string | null;
  origem: string;
  criado_em: string;
};

export type MaquinaCartao = {
  id: string;
  nome: string;
  conta_id: string | null;
  taxa_debito: number;
  taxa_credito: number;
  taxa_parcelado: number;
  dias_debito: number;
  dias_credito: number;
  /** Cielo, Stone, Rede... (agrupa a previsão de recebíveis). */
  operadora?: string | null;
  /** Parcelado cai tudo de uma vez (antecipação automática). */
  parcelado_antecipado?: boolean;
  ativo: boolean;
};

export type MovimentoEstoque = {
  id: string;
  produto_id: string;
  quantidade: number;
  custo_unitario: number | null;
  origem: "os" | "compra" | "ajuste" | "balcao" | "devolucao";
  os_id: string | null;
  compra_id: string | null;
  venda_id: string | null;
  observacao: string | null;
  criado_em: string;
};

export type Compra = {
  id: string;
  numero: number;
  fornecedor_id: string | null;
  numero_nota: string | null;
  data: string;
  situacao: "aberta" | "recebida" | "cancelada";
  frete: number;
  total: number;
  recebida_em: string | null;
  observacoes: string | null;
  criado_em: string;
};

export type ItemCompra = { id: string; compra_id: string; produto_id: string; quantidade: number; custo_unitario: number };

export type Kit = { id: string; nome: string; modelos: string | null; observacoes: string | null; ativo: boolean };
export type ItemKit = { id: string; kit_id: string; tipo: "peca" | "servico"; produto_id: string | null; servico_id: string | null; quantidade: number };

export type SituacaoAgendamento = "marcado" | "confirmado" | "chegou" | "faltou" | "cancelado";
export type Agendamento = {
  id: string;
  inicio: string;
  duracao_min: number;
  cliente_id: string | null;
  moto_id: string | null;
  nome: string;
  telefone: string | null;
  moto_texto: string | null;
  servico: string | null;
  mecanico_id: string | null;
  situacao: SituacaoAgendamento;
  os_id: string | null;
  observacoes: string | null;
};

export type Venda = { id: string; numero: number; cliente_id: string | null; desconto: number; total: number; situacao: "concluida" | "cancelada"; criado_em: string; cancelada_em?: string | null; motivo_cancelamento?: string | null };
