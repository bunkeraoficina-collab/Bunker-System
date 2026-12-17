/** Leitura de planilhas do financeiro (Excel/CSV) em lançamentos. Funções puras, usadas no navegador. */

export type Celula = string | number | boolean | Date | null | undefined;

export type Mapeamento = {
  data: number;
  descricao: number;
  valor: number;
  tipo: number | null; // coluna com "entrada/saída"; null = pelo sinal do valor ou tipo fixo
  tipoFixo: "sinal" | "entrada" | "saida";
  categoria: number | null;
  forma: number | null;
  vencimento: number | null; // se a planilha separa vencimento e pagamento
  pago: number | null; // coluna "pago?" (sim/não); null = tudo pago
};

export type LinhaImportada = {
  tipo: "entrada" | "saida";
  descricao: string;
  valor: number;
  vencimento: string;
  pago_em: string | null;
  categoria: string | null;
  forma: string | null;
};

export type LinhaComErro = { linha: number; erro: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function lerData(v: Celula): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return iso(v);
  if (typeof v === "number" && v > 20000 && v < 80000) return iso(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000));
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = new Date(Date.UTC(ano, Number(m[2]) - 1, Number(m[1])));
    return d.getUTCDate() === Number(m[1]) ? iso(d) : null;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function lerValor(v: Celula): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  let s = v.trim().replace(/R\$\s?/i, "").replace(/\s/g, "");
  if (!s) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1, -1); }
  if (s.startsWith("-")) { negativo = true; s = s.slice(1); }
  // "1.234,56" (BR) ou "1,234.56" (US) ou "1234.56"
  if (s.includes(",") && (!s.includes(".") || s.lastIndexOf(",") > s.lastIndexOf("."))) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? (negativo ? -n : n) : null;
}

export function lerTipo(v: Celula): "entrada" | "saida" | null {
  const s = String(v ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!s) return null;
  if (/^(e|entrada|receita|recebimento|recebido|credito|c|\+)/.test(s)) return "entrada";
  if (/^(s|saida|despesa|pagamento|pago|debito|d|-)/.test(s)) return "saida";
  return null;
}

const sim = (v: Celula) => {
  if (typeof v === "boolean") return v;
  const s = String(v ?? "").trim().toLowerCase();
  return ["sim", "s", "x", "pago", "ok", "yes", "1", "true", "recebido"].includes(s);
};

/** Acha a linha do cabeçalho: a primeira com 3 ou mais células preenchidas. */
export function acharCabecalho(linhas: Celula[][]): number {
  const i = linhas.findIndex((l) => l.filter((c) => c !== null && c !== undefined && String(c).trim() !== "").length >= 3);
  return Math.max(i, 0);
}

/** Sugere o mapeamento pelos nomes das colunas. */
export function sugerirMapeamento(cabecalho: Celula[]): Partial<Mapeamento> {
  const nomes = cabecalho.map((c) => String(c ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  const achar = (...re: RegExp[]) => {
    const i = nomes.findIndex((n) => re.some((r) => r.test(n)));
    return i >= 0 ? i : null;
  };
  return {
    data: achar(/^data/, /pagamento|pago em|dt/) ?? undefined,
    descricao: achar(/descri|historico|hist|detalhe|nome/) ?? undefined,
    valor: achar(/valor|total|quantia|r\$/) ?? undefined,
    tipo: achar(/^tipo|entrada.?\/?.?saida|natureza|e\/s/),
    categoria: achar(/categoria|classifica|conta contabil|grupo/),
    forma: achar(/forma|meio|pagto/),
    vencimento: achar(/venc/),
    pago: achar(/^pago\??$|situa|status/),
  };
}

/** Transforma as linhas da planilha em lançamentos, separando as que não deu para ler. */
export function converter(linhas: Celula[][], inicio: number, m: Mapeamento) {
  const ok: LinhaImportada[] = [];
  const erros: LinhaComErro[] = [];
  linhas.slice(inicio).forEach((l, i) => {
    const numero = inicio + i + 1;
    if (l.every((c) => c === null || c === undefined || String(c).trim() === "")) return;
    const data = lerData(l[m.data]);
    const valorBruto = lerValor(l[m.valor]);
    const descricao = String(l[m.descricao] ?? "").trim();
    if (!data) return erros.push({ linha: numero, erro: "data não reconhecida" });
    if (valorBruto === null || valorBruto === 0) return erros.push({ linha: numero, erro: "valor vazio ou inválido" });
    let tipo: "entrada" | "saida" | null =
      m.tipo !== null ? lerTipo(l[m.tipo]) : m.tipoFixo === "sinal" ? (valorBruto < 0 ? "saida" : "entrada") : m.tipoFixo;
    if (!tipo && m.tipo !== null) tipo = valorBruto < 0 ? "saida" : null;
    if (!tipo) return erros.push({ linha: numero, erro: "não deu para saber se é entrada ou saída" });
    const vencimento = (m.vencimento !== null ? lerData(l[m.vencimento]) : null) ?? data;
    const pago = m.pago === null ? true : sim(l[m.pago]);
    ok.push({
      tipo,
      descricao: (descricao || "(sem descrição)").slice(0, 300),
      valor: Math.round(Math.abs(valorBruto) * 100) / 100,
      vencimento,
      pago_em: pago ? data : null,
      categoria: m.categoria !== null ? String(l[m.categoria] ?? "").trim() || null : null,
      forma: m.forma !== null ? String(l[m.forma] ?? "").trim() || null : null,
    });
  });
  return { ok, erros };
}

/** CSV simples (separador ; ou , detectado), com aspas. */
export function lerCSV(texto: string): string[][] {
  const primeira = texto.split(/\r?\n/, 1)[0] ?? "";
  const sep = (primeira.match(/;/g)?.length ?? 0) >= (primeira.match(/,/g)?.length ?? 0) ? ";" : ",";
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = "";
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = "";
    } else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}
