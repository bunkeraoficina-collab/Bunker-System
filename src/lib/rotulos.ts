/** Cores dos selos de situação usados em várias telas. */
export const SELO_COMPRA = { aberta: "bg-amarelo/20 text-amarelo", recebida: "bg-verde/20 text-verde", cancelada: "bg-parede text-apagado" };

export const AGENDAMENTO = {
  marcado: { rotulo: "Marcado", cor: "bg-parede text-texto" },
  confirmado: { rotulo: "Confirmado", cor: "bg-amarelo/20 text-amarelo" },
  chegou: { rotulo: "Chegou", cor: "bg-verde/20 text-verde" },
  faltou: { rotulo: "Faltou", cor: "bg-ferrugem/20 text-ferrugem" },
  cancelado: { rotulo: "Cancelado", cor: "bg-parede text-apagado line-through" },
} as const;
