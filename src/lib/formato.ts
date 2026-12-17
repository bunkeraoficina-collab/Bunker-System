import type { SituacaoOS } from "@/lib/tipos";

const moedaFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dataFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
const dataHoraFmt = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export const moeda = (v: number | string | null | undefined) => moedaFmt.format(Number(v ?? 0));

export const data = (v: string | null | undefined) => {
  if (!v) return "";
  // Datas sem hora (AAAA-MM-DD) não podem cair no dia anterior pelo fuso.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00-03:00`) : new Date(v);
  return dataFmt.format(d);
};

export const dataHora = (v: string | null | undefined) => (v ? dataHoraFmt.format(new Date(v)) : "");

/** Número para mostrar em campo de formulário (vírgula decimal, sem zeros sobrando). */
export const numeroCampo = (v: number | string | null | undefined) =>
  v === null || v === undefined || v === "" ? "" : String(Number(v)).replace(".", ",");

/** Placa no formato de leitura: ABC-1234 ou ABC1D23. */
export const placa = (p: string | null | undefined) => {
  if (!p) return "";
  return /^[A-Z]{3}\d{4}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p;
};

export const diasDesde = (v: string) =>
  Math.max(0, Math.floor((Date.now() - new Date(v).getTime()) / 86_400_000));

export const SITUACOES: Record<SituacaoOS, { rotulo: string; cor: string; dentro: boolean }> = {
  orcamento: { rotulo: "Orçamento", cor: "bg-aco text-papel", dentro: true },
  aguardando_aprovacao: { rotulo: "Aguardando aprovação", cor: "bg-[#6b5a1e] text-papel", dentro: true },
  aprovada: { rotulo: "Aprovada", cor: "bg-[#1f4e6b] text-papel", dentro: true },
  em_execucao: { rotulo: "Em execução", cor: "bg-amarelo text-fundo", dentro: true },
  aguardando_peca: { rotulo: "Aguardando peça", cor: "bg-ferrugem text-papel", dentro: true },
  pronta: { rotulo: "Pronta", cor: "bg-verde text-fundo", dentro: true },
  entregue: { rotulo: "Entregue", cor: "bg-parede text-apagado", dentro: false },
  cancelada: { rotulo: "Cancelada", cor: "bg-parede text-apagado line-through", dentro: false },
};

export const ORDEM_SITUACOES: SituacaoOS[] = [
  "orcamento",
  "aguardando_aprovacao",
  "aprovada",
  "em_execucao",
  "aguardando_peca",
  "pronta",
  "entregue",
  "cancelada",
];

/** Próximo passo natural do fluxo, usado no botão rápido do quadro. */
export const PROXIMA: Partial<Record<SituacaoOS, SituacaoOS>> = {
  orcamento: "aguardando_aprovacao",
  aguardando_aprovacao: "aprovada",
  aprovada: "em_execucao",
  em_execucao: "pronta",
  aguardando_peca: "em_execucao",
  pronta: "entregue",
};

/** Data (AAAA-MM-DD, horário de Brasília) de N-1 dias atrás: o começo de um período de N dias. */
export const inicioDoPeriodo = (dias: number) =>
  new Date(Date.now() - (dias - 1) * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** Hoje (AAAA-MM-DD, horário de Brasília). */
export const hoje = () => inicioDoPeriodo(1);
