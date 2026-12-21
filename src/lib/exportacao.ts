/**
 * Exportação de dados (ZIP com um CSV por tabela + manifesto.json). Funções puras: a rota
 * busca o retrato do banco (função exportar_dados, uma leitura só) e monta os arquivos aqui.
 *
 * Não é backup restaurável pela tela de importação (aquela lê o formato do OficinaSystem).
 * Serve para conferência, Excel e guarda externa.
 */

export const VERSAO_FORMATO = 2;

export type RetratoBanco = {
  versao_formato: number;
  versao_banco: string;
  gerado_em: string;
  tabelas: Record<string, { colunas: string[]; total: number }>;
  somas: Record<string, number>;
  linhas: Record<string, Record<string, unknown>[]>;
};

export type Manifesto = {
  formato: "bunker-exportacao";
  versao_formato: number;
  versao_banco: string;
  gerado_em: string;
  tabelas: Record<string, { arquivo: string; linhas: number; colunas: string[] }>;
  somas: Record<string, number>;
  observacao: string;
};

export function celulaCSV(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = typeof v === "object" ? JSON.stringify(v) : String(v);
  // Evita que o Excel trate texto como fórmula.
  if (/^[\s=+\-@]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Uma tabela em CSV (";", BOM para o Excel). O cabeçalho vai mesmo sem linhas. */
export function tabelaCSV(colunas: string[], linhas: Record<string, unknown>[]): string {
  const corpo = linhas.map((l) => colunas.map((c) => celulaCSV(l[c])).join(";"));
  return "\uFEFF" + [colunas.join(";"), ...corpo].join("\r\n");
}

/**
 * Monta os arquivos do ZIP e confere: cada tabela do retrato tem que sair com exatamente o
 * total contado no banco, com IDs distintos. Se não bater, lança erro (a rota responde
 * falha em vez de entregar um ZIP incompleto).
 */
export function montarExportacao(retrato: RetratoBanco): { arquivos: { nome: string; conteudo: string }[]; manifesto: Manifesto } {
  if (!retrato || typeof retrato !== "object" || !retrato.tabelas || !retrato.linhas) {
    throw new Error("Resposta do banco sem as tabelas.");
  }
  const arquivos: { nome: string; conteudo: string }[] = [];
  const manifesto: Manifesto = {
    formato: "bunker-exportacao",
    versao_formato: VERSAO_FORMATO,
    versao_banco: retrato.versao_banco,
    gerado_em: retrato.gerado_em,
    tabelas: {},
    somas: retrato.somas ?? {},
    observacao:
      "Exportação do Bunker System: um CSV por tabela, separado por ponto e vírgula. Fora: usuários, link secreto do cliente e cópia interna do Desfazer. Para recompor funcionários, convide de novo pelo sistema; links de cliente novos são gerados na OS.",
  };

  for (const nome of Object.keys(retrato.tabelas).sort()) {
    const { colunas, total } = retrato.tabelas[nome];
    const linhas = retrato.linhas[nome];
    if (!Array.isArray(linhas)) throw new Error(`Tabela ${nome} veio sem linhas.`);
    if (linhas.length !== Number(total)) {
      throw new Error(`Tabela ${nome}: o banco contou ${total} e vieram ${linhas.length}.`);
    }
    if (colunas.includes("id")) {
      const ids = new Set(linhas.map((l) => String(l.id)));
      if (ids.size !== linhas.length) throw new Error(`Tabela ${nome}: há IDs repetidos na exportação.`);
    }
    const arquivo = `${nome}.csv`;
    arquivos.push({ nome: arquivo, conteudo: tabelaCSV(colunas, linhas) });
    manifesto.tabelas[nome] = { arquivo, linhas: linhas.length, colunas };
  }
  for (const nome of Object.keys(retrato.linhas)) {
    if (!(nome in retrato.tabelas)) throw new Error(`Tabela ${nome} veio sem contagem.`);
  }

  arquivos.push({ nome: "manifesto.json", conteudo: JSON.stringify(manifesto, null, 2) });
  return { arquivos, manifesto };
}
