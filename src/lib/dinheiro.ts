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
