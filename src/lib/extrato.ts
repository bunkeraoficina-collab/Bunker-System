/** Leitura de extrato bancário (OFX ou CSV) para a conciliação. Sem acesso ao banco: testável. */

export type LinhaExtrato = {
  /** AAAA-MM-DD */
  data: string;
  /** Positivo = entrou na conta; negativo = saiu. */
  valor: number;
  descricao: string;
  documento: string | null;
  /** Identifica a linha para não importar duas vezes (FITID do OFX ou data|valor|descrição|ordem). */
  chave: string;
};

export type Extrato = {
  formato: "ofx" | "csv";
  linhas: LinhaExtrato[];
  inicio: string | null;
  fim: string | null;
  /** Saldo final informado pelo banco (OFX LEDGERBAL), se houver. */
  saldoFinal: number | null;
  /** Linhas ignoradas (saldo do dia, sem data ou sem valor). */
  ignoradas: number;
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Texto do arquivo: tenta UTF-8; se aparecer caractere inválido, lê como Windows-1252 (comum em OFX de banco). */
export function decodificar(bytes: Uint8Array): string {
  const utf = new TextDecoder("utf-8").decode(bytes);
  if (!utf.includes("\uFFFD")) return utf;
  return new TextDecoder("windows-1252").decode(bytes);
}

/** "1.234,56", "-1234.56", "R$ 50,00", "(50,00)", "50,00 D" → número. null se não for número. */
export function lerValor(bruto: string): number | null {
  let s = bruto.replace(/\s+/g, " ").trim();
  if (!s) return null;
  let sinal = 1;
  if (/^\(.*\)$/.test(s)) { sinal = -1; s = s.slice(1, -1); }
  if (/\s?D$/i.test(s)) { sinal = -1; s = s.replace(/\s?D$/i, ""); } else s = s.replace(/\s?C$/i, "");
  s = s.replace(/R\$/i, "").replace(/\s/g, "");
  if (s.startsWith("-")) { sinal *= -1; s = s.slice(1); } else if (s.startsWith("+")) s = s.slice(1);
  if (s.endsWith("-")) { sinal *= -1; s = s.slice(0, -1); }
  if (!/^[\d.,]+$/.test(s)) return null;
  const virgula = s.lastIndexOf(",");
  const ponto = s.lastIndexOf(".");
  if (virgula > ponto) s = s.replace(/\./g, "").replace(",", ".");
  else if (ponto > virgula && virgula >= 0) s = s.replace(/,/g, "");
  else if (ponto >= 0 && virgula < 0 && /\.\d{3}$/.test(s) && (s.match(/\./g) ?? []).length > 1) s = s.replace(/\./g, "");
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100 * sinal) / 100;
}

/** "31/12/2026", "31/12/26", "2026-12-31", "20261231..." → "2026-12-31". */
export function lerData(bruto: string): string | null {
  const s = bruto.trim();
  let a: number, m: number, d: number;
  let r = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/);
  if (r) { d = +r[1]; m = +r[2]; a = +r[3] < 100 ? 2000 + +r[3] : +r[3]; }
  else if ((r = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) { a = +r[1]; m = +r[2]; d = +r[3]; }
  else if ((r = s.match(/^(\d{4})(\d{2})(\d{2})/))) { a = +r[1]; m = +r[2]; d = +r[3]; }
  else return null;
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/** Chave da linha sem identificador do banco: a mesma linha no mesmo arquivo (ou num arquivo
 *  que repete o período) sempre dá a mesma chave; linhas iguais no mesmo dia ganham a ordem. */
function chavesPorConteudo(linhas: Omit<LinhaExtrato, "chave">[]): string[] {
  const vistos = new Map<string, number>();
  return linhas.map((l) => {
    const base = `${l.data}|${Math.round(l.valor * 100)}|${semAcento(l.descricao).replace(/\s+/g, " ").slice(0, 80)}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    return `${base}|${n}`;
  });
}

const PULAR = /^(saldo|s a l d o|saldo do dia|saldo anterior|saldo final|saldo disponivel|total)\b/;

function limites(linhas: LinhaExtrato[]) {
  const datas = linhas.map((l) => l.data).sort();
  return { inicio: datas[0] ?? null, fim: datas[datas.length - 1] ?? null };
}

// ---------------------------------------------------------------------------
// OFX (SGML ou XML): blocos <STMTTRN> com DTPOSTED, TRNAMT, FITID, MEMO/NAME.
export function lerOFX(texto: string): Extrato {
  const campo = (bloco: string, nome: string) => {
    const r = bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, "i"));
    return r ? r[1].trim() : "";
  };
  const blocos = texto.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0]);
  const brutas: (Omit<LinhaExtrato, "chave"> & { fitid: string })[] = [];
  let ignoradas = 0;
  for (const b of blocos) {
    const data = lerData(campo(b, "DTPOSTED"));
    const v = campo(b, "TRNAMT");
    const valor = v ? Number(v.replace(",", ".")) : NaN;
    const descricao = [campo(b, "NAME"), campo(b, "MEMO")].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(" · ");
    if (!data || !Number.isFinite(valor) || valor === 0) { ignoradas++; continue; }
    brutas.push({ data, valor: Math.round(valor * 100) / 100, descricao: descricao || "(sem descrição)", documento: campo(b, "CHECKNUM") || campo(b, "REFNUM") || null, fitid: campo(b, "FITID") });
  }
  const porConteudo = chavesPorConteudo(brutas);
  const fitidsRepetidos = new Set(brutas.map((l) => l.fitid).filter((f, i, a) => f && a.indexOf(f) !== i));
  const linhas = brutas.map((l, i) => ({
    data: l.data, valor: l.valor, descricao: l.descricao, documento: l.documento,
    chave: l.fitid && !fitidsRepetidos.has(l.fitid) ? `fitid:${l.fitid}` : porConteudo[i],
  }));
  const saldo = texto.match(/<LEDGERBAL>[\s\S]*?<BALAMT>([^<\r\n]+)/i);
  const saldoFinal = saldo ? Number(saldo[1].trim().replace(",", ".")) : NaN;
  const ini = lerData(texto.match(/<DTSTART>([^<\r\n]+)/i)?.[1] ?? "");
  const fim = lerData(texto.match(/<DTEND>([^<\r\n]+)/i)?.[1] ?? "");
  const l = limites(linhas);
  return { formato: "ofx", linhas, inicio: ini ?? l.inicio, fim: fim ?? l.fim, saldoFinal: Number.isFinite(saldoFinal) ? saldoFinal : null, ignoradas };
}

// ---------------------------------------------------------------------------
// CSV: acha a linha de cabeçalho (coluna de data + valor, ou crédito/débito), separador ; , ou tab.
function separar(linha: string, sep: string): string[] {
  const out: string[] = [];
  let atual = "", aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (ch === '"') {
      if (aspas && linha[i + 1] === '"') { atual += '"'; i++; } else aspas = !aspas;
    } else if (ch === sep && !aspas) { out.push(atual); atual = ""; }
    else atual += ch;
  }
  out.push(atual);
  return out.map((c) => c.trim());
}

export function lerCSV(texto: string): Extrato {
  const linhasTexto = texto.replace(/^\uFEFF/, "").split(/\r?\n/);
  let cab = -1, sep = ";", cols: string[] = [];
  for (let i = 0; i < Math.min(linhasTexto.length, 30) && cab < 0; i++) {
    for (const s of [";", ",", "\t"]) {
      const c = separar(linhasTexto[i], s).map(semAcento);
      const temData = c.some((x) => x.startsWith("data"));
      const temValor = c.some((x) => x.startsWith("valor") || x === "credito" || x === "debito" || x.startsWith("credito (") || x.startsWith("debito ("));
      if (temData && temValor) { cab = i; sep = s; cols = c; break; }
    }
  }
  if (cab < 0) throw new Error("Não achei o cabeçalho do extrato (precisa de uma coluna de data e uma de valor).");
  const idx = (...nomes: string[]) => cols.findIndex((c) => nomes.some((n) => c === n || c.startsWith(n)));
  const iData = idx("data lancamento", "data do lancamento", "data movimento", "data");
  const iValor = cols.findIndex((c) => c.startsWith("valor"));
  const iCred = idx("credito");
  const iDeb = idx("debito");
  const iDesc = [idx("descricao"), idx("historico"), idx("lancamento"), idx("memo"), idx("detalhe")].filter((i) => i >= 0 && i !== iData);
  const iDoc = idx("documento", "doc", "n documento", "numero do documento");
  const iId = idx("identificador", "id transacao", "id da transacao");

  const brutas: (Omit<LinhaExtrato, "chave"> & { id: string })[] = [];
  let ignoradas = 0;
  for (const bruta of linhasTexto.slice(cab + 1)) {
    if (!bruta.trim()) continue;
    const c = separar(bruta, sep);
    const data = lerData(c[iData] ?? "");
    const descricao = iDesc.map((i) => c[i] ?? "").filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(" · ");
    let valor: number | null = null;
    if (iValor >= 0) valor = lerValor(c[iValor] ?? "");
    if ((valor === null || valor === 0) && (iCred >= 0 || iDeb >= 0)) {
      const cr = iCred >= 0 ? lerValor(c[iCred] ?? "") : null;
      const db = iDeb >= 0 ? lerValor(c[iDeb] ?? "") : null;
      valor = cr ? Math.abs(cr) : db ? -Math.abs(db) : null;
    }
    if (!data || valor === null || valor === 0 || PULAR.test(semAcento(descricao))) { ignoradas++; continue; }
    brutas.push({ data, valor, descricao: descricao || "(sem descrição)", documento: iDoc >= 0 ? c[iDoc] || null : null, id: iId >= 0 ? c[iId] ?? "" : "" });
  }
  const porConteudo = chavesPorConteudo(brutas);
  const linhas = brutas.map((l, i) => ({ data: l.data, valor: l.valor, descricao: l.descricao, documento: l.documento, chave: l.id ? `id:${l.id}` : porConteudo[i] }));
  return { formato: "csv", linhas, ...limites(linhas), saldoFinal: null, ignoradas };
}

/** Escolhe o leitor pelo conteúdo (OFX tem <OFX> ou <STMTTRN>). */
export function lerExtrato(nomeArquivo: string, texto: string): Extrato {
  if (/<OFX>|<STMTTRN>/i.test(texto) || /\.ofx$/i.test(nomeArquivo)) return lerOFX(texto);
  return lerCSV(texto);
}
