/**
 * Emissão de notas fiscais.
 *
 * Hoje só existe o provedor "manual": a nota é emitida fora (portal da prefeitura, NFS-e Nacional
 * ou programa do contador) e registrada aqui com número, chave e link do PDF.
 *
 * Para emitir direto do sistema, falta o contador definir:
 * - regime tributário (Simples Nacional, MEI, Lucro Presumido) e CNAE;
 * - se a oficina emite NFS-e (serviço), NF-e/NFC-e (peças) ou as duas;
 * - qual emissor usar (ex.: Focus NFe, PlugNotas, NFE.io), com certificado digital A1.
 * Aí basta criar um arquivo neste diretório que implemente `EmissorFiscal` e ligá-lo em `emissorAtual`.
 */

export type TipoNota = "nfse" | "nfe" | "nfce";

export type ConfigFiscal = {
  provedor: "manual" | string;
  ambiente: "homologacao" | "producao";
  cnpj?: string;
  razao_social?: string;
  inscricao_municipal?: string;
  inscricao_estadual?: string;
  regime?: string;
  municipio?: string;
  codigo_servico?: string; // item da lista de serviços / código de tributação nacional
  aliquota_iss?: number;
};

export type PedidoNota = {
  tipo: TipoNota;
  referencia: string;
  valor: number;
  descricao: string;
  tomador: { nome: string; cpf_cnpj?: string | null; email?: string | null; endereco?: string | null };
  itens: { descricao: string; quantidade: number; valor_unitario: number; tipo: "peca" | "servico" }[];
};

export type RetornoNota = {
  situacao: "processando" | "autorizada" | "rejeitada";
  numero?: string;
  serie?: string;
  chave?: string;
  link_pdf?: string;
  link_xml?: string;
  mensagem?: string;
};

export interface EmissorFiscal {
  nome: string;
  emitir(pedido: PedidoNota, config: ConfigFiscal): Promise<RetornoNota>;
  consultar(referencia: string, tipo: TipoNota, config: ConfigFiscal): Promise<RetornoNota>;
  cancelar(referencia: string, tipo: TipoNota, justificativa: string, config: ConfigFiscal): Promise<RetornoNota>;
}

/** Emissor configurado, ou null quando as notas são registradas à mão. */
export function emissorAtual(config: ConfigFiscal): EmissorFiscal | null {
  switch (config.provedor) {
    case "manual":
    default:
      return null;
  }
}

export const NOMES_NOTA: Record<TipoNota, string> = { nfse: "NFS-e (serviço)", nfe: "NF-e (peças)", nfce: "NFC-e (consumidor)" };
