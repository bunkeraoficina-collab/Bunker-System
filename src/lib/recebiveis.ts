/** Recebíveis da maquininha: agrupamentos da previsão de repasse (sem acesso ao banco, testável). */

/** Bandeiras oferecidas no recebimento em cartão. */
export const BANDEIRAS = ["Visa", "Mastercard", "Elo", "Hipercard", "American Express", "Outra"] as const;

export type Recebivel = {
  id: string;
  lancamento_id: string;
  maquina_id: string | null;
  forma: "debito" | "credito";
  bandeira: string | null;
  parcela: number;
  parcelas: number;
  venda_em: string;
  previsto_para: string;
  valor_bruto: number;
  taxa: number;
  valor_liquido: number;
  situacao: "previsto" | "liquidado" | "cancelado";
  liquidado_em: string | null;
  observacao: string | null;
};

export type Grupo = { chave: string; bruto: number; taxa: number; liquido: number; quantidade: number };

const c = (v: number | string) => Math.round(Number(v) * 100);

/** Soma em centavos por uma chave (operadora, bandeira, dia). Ordena pelo maior líquido, ou pela chave. */
export function agrupar(lista: Recebivel[], chave: (r: Recebivel) => string, porChave = false): Grupo[] {
  const mapa = new Map<string, { b: number; t: number; l: number; n: number }>();
  for (const r of lista) {
    const k = chave(r);
    const g = mapa.get(k) ?? { b: 0, t: 0, l: 0, n: 0 };
    g.b += c(r.valor_bruto);
    g.t += c(r.taxa);
    g.l += c(r.valor_liquido);
    g.n += 1;
    mapa.set(k, g);
  }
  const grupos = [...mapa.entries()].map(([k, g]) => ({ chave: k, bruto: g.b / 100, taxa: g.t / 100, liquido: g.l / 100, quantidade: g.n }));
  return grupos.sort((a, b) => (porChave ? a.chave.localeCompare(b.chave) : b.liquido - a.liquido || a.chave.localeCompare(b.chave)));
}

/** Situação para a tela: previsto com data passada é "atrasado". */
export function situacaoNaTela(r: Pick<Recebivel, "situacao" | "previsto_para">, hoje: string): "previsto" | "atrasado" | "liquidado" | "cancelado" {
  if (r.situacao === "previsto" && r.previsto_para < hoje) return "atrasado";
  return r.situacao;
}

/** Totais dos previstos: tudo, atrasados e próximos N dias (a partir de hoje). */
export function totaisPrevistos(lista: Recebivel[], hoje: string, ate7: string) {
  let total = 0, atrasado = 0, semana = 0, nAtrasado = 0;
  for (const r of lista) {
    if (r.situacao !== "previsto") continue;
    const v = c(r.valor_liquido);
    total += v;
    if (r.previsto_para < hoje) { atrasado += v; nAtrasado += 1; }
    else if (r.previsto_para <= ate7) semana += v;
  }
  return { total: total / 100, atrasado: atrasado / 100, semana: semana / 100, nAtrasado };
}
