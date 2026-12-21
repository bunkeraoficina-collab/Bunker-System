/** Sugestões para casar uma linha do extrato (sem acesso ao banco, testável). */

export type LancamentoCandidato = {
  id: string; tipo: "entrada" | "saida"; descricao: string; valor: number; taxa_cartao?: number | null;
  pago_em: string | null; vencimento: string; forma: string | null;
};
export type RecebivelCandidato = { id: string; maquina_id: string | null; previsto_para: string; valor_liquido: number };
export type SugestaoRecebiveis = { ids: string[]; dia: string; maquina_id: string | null; total: number };

const c = (v: number | string | null | undefined) => Math.round(Number(v ?? 0) * 100);
const dias = (a: string, b: string) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;

/** Lançamentos com o mesmo valor (líquido da taxa, nas entradas) e sentido, até 15 dias, mais perto primeiro. */
export function sugerirLancamentos(linha: { data: string; valor: number }, lancs: LancamentoCandidato[], jaCasados: Set<string>, max = 5) {
  const alvo = Math.abs(c(linha.valor));
  const tipo = linha.valor > 0 ? "entrada" : "saida";
  return lancs
    .filter((l) => l.tipo === tipo && !jaCasados.has(l.id) && c(l.valor) - (tipo === "entrada" ? c(l.taxa_cartao) : 0) === alvo)
    .map((l) => ({ l, d: dias(l.pago_em ?? l.vencimento, linha.data) }))
    .filter((x) => x.d <= 15)
    .sort((a, b) => a.d - b.d)
    .slice(0, max)
    .map((x) => x.l);
}

/** Repasse de cartão: um recebível com o valor, ou a soma de um dia (por máquina ou de todas), de 7 dias antes até 1 depois. */
export function sugerirRecebiveis(linha: { data: string; valor: number }, recs: RecebivelCandidato[], max = 3): SugestaoRecebiveis[] {
  if (linha.valor <= 0) return [];
  const alvo = c(linha.valor);
  const perto = recs.filter((r) => {
    const d = (Date.parse(`${r.previsto_para}T12:00:00Z`) - Date.parse(`${linha.data}T12:00:00Z`)) / 86_400_000;
    return d >= -7 && d <= 1;
  });
  const out: SugestaoRecebiveis[] = [];
  const chave = new Set<string>();
  const add = (s: SugestaoRecebiveis) => {
    const k = [...s.ids].sort().join(",");
    if (!chave.has(k)) { chave.add(k); out.push(s); }
  };
  for (const r of perto) if (c(r.valor_liquido) === alvo) add({ ids: [r.id], dia: r.previsto_para, maquina_id: r.maquina_id, total: alvo / 100 });
  const grupos = new Map<string, RecebivelCandidato[]>();
  for (const r of perto) {
    for (const k of [`${r.previsto_para}|${r.maquina_id ?? ""}`, `${r.previsto_para}|*`]) grupos.set(k, [...(grupos.get(k) ?? []), r]);
  }
  for (const [k, g] of grupos) {
    if (g.length < 2 || g.reduce((s, r) => s + c(r.valor_liquido), 0) !== alvo) continue;
    const [dia, maq] = k.split("|");
    add({ ids: g.map((r) => r.id), dia, maquina_id: maq === "*" ? null : maq || null, total: alvo / 100 });
  }
  return out.sort((a, b) => dias(a.dia, linha.data) - dias(b.dia, linha.data)).slice(0, max);
}
