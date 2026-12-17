import type { Checklist } from "@/lib/tipos";

export const ESTADOS_CHECKLIST = { ok: "OK", avaria: "Avaria", na: "N/A" } as const;
export const NIVEIS_COMBUSTIVEL = ["Reserva", "1/4", "1/2", "3/4", "Cheio"];

export const ITENS_CHECKLIST_PADRAO = [
  "Painel e luzes de aviso",
  "Farol, lanterna e setas",
  "Retrovisores",
  "Buzina",
  "Pneus",
  "Freios",
  "Corrente / relação",
  "Carenagem e pintura (riscos, trincas)",
  "Bancos",
  "Documento da moto",
  "Chave reserva",
  "Capacete / acessórios",
];

/** Lê os itens configurados (configuracoes.checklist_itens) com fallback para o padrão. */
export function itensDoChecklist(valor: unknown): string[] {
  return Array.isArray(valor) && valor.every((v) => typeof v === "string") && valor.length > 0 ? valor : ITENS_CHECKLIST_PADRAO;
}

export function checklistVazio(c: Checklist | null | undefined) {
  return !c || (Object.keys(c.itens ?? {}).length === 0 && !c.combustivel && !c.observacao);
}
