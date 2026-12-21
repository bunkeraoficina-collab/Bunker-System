import type { Conta, FormaPagamento } from "@/lib/tipos";

export const FORMAS: Record<FormaPagamento, string> = {
  dinheiro: "Dinheiro",
  pix: "Pix",
  debito: "Débito",
  credito: "Crédito",
  boleto: "Boleto",
  transferencia: "Transferência",
  outro: "Outro",
};

export const LISTA_FORMAS = Object.keys(FORMAS) as FormaPagamento[];

/** Conta onde cai cada forma de pagamento (a primeira conta ativa que aceita a forma). */
export function contaPadrao(contas: Conta[], forma: FormaPagamento): string | undefined {
  return contas.find((c) => c.ativo && c.formas.includes(forma))?.id ?? contas.find((c) => c.ativo)?.id;
}

/** Hoje em Brasília, no formato do banco (AAAA-MM-DD). */
export const hojeISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** Soma meses a uma data AAAA-MM-DD, segurando o dia no fim do mês (31/01 + 1 = 28/02). */
export function somarMeses(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + n, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** Primeiro e último dia do mês de uma data AAAA-MM-DD. */
export function limitesDoMes(iso: string): { de: string; ate: string } {
  const [a, m] = iso.split("-").map(Number);
  const ate = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  return { de: `${iso.slice(0, 7)}-01`, ate };
}

/** Valor em reais para centavos inteiros (evita resíduo de ponto flutuante: 0,1 + 0,7). */
export const centavos = (reais: number) => Math.round(Number(reais) * 100);

/** Divide um valor em N parcelas de centavos exatos (a diferença vai na primeira).
 *  Nunca cria parcela zerada: N precisa ser no máximo o total em centavos. */
export function dividirEmParcelas(total: number, n: number): number[] {
  const c = centavos(total);
  if (!Number.isInteger(n) || n < 1) throw new Error("Número de parcelas inválido.");
  if (c <= 0) throw new Error("Valor precisa ser maior que zero.");
  if (n > c) throw new Error(`R$ ${(c / 100).toFixed(2).replace(".", ",")} não dá para dividir em ${n} parcelas.`);
  const base = Math.floor(c / n);
  return Array.from({ length: n }, (_, i) => (base + (i === 0 ? c - base * n : 0)) / 100);
}

export const NOMES_MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
