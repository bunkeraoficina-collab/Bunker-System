/**
 * Regras puras (sem banco e sem Next), usadas pelas telas e testadas em tests/regras.test.mjs.
 * Não importe nada com "@/..." aqui: o teste roda direto no Node.
 */

// ---------------------------------------------------------------------------
// Aviso de moto pronta no WhatsApp (itens 19, 20 e 21 da auditoria).

export type SituacaoAviso = "aberto" | "confirmado" | "reservado" | "enviado" | "incerto" | "erro";
export type AvisoDoCiclo = { situacao: SituacaoAviso | string; ciclo: string | null };

/**
 * Estado do aviso no ciclo atual da OS:
 * - pendente: ninguém avisou neste ciclo (ou só deu erro)
 * - aberto: abriram o WhatsApp, mas ninguém confirmou que mandou
 * - incerto: a API foi chamada e não sabemos se a mensagem saiu (não reenviar sozinho)
 * - enviado: a API da Meta aceitou (não garante que chegou)
 * - confirmado: quem abriu o WhatsApp confirmou que mandou
 */
export type EstadoAviso = "pendente" | "aberto" | "incerto" | "enviado" | "confirmado";

/** Início do ciclo atual: quando a OS ficou pronta (ou a abertura, para OS antigas sem essa data). */
export function cicloDaOS(os: { pronta_em?: string | null; aberta_em: string }): string {
  return os.pronta_em ?? os.aberta_em;
}

const instante = (v: string | null | undefined) => (v ? Date.parse(v) : NaN);

/** O mesmo critério no quadro e na página da OS. */
export function estadoAviso(avisos: AvisoDoCiclo[], ciclo: string): EstadoAviso {
  const alvo = instante(ciclo);
  const doCiclo = avisos.filter((a) => instante(a.ciclo) === alvo).map((a) => a.situacao);
  if (doCiclo.includes("confirmado")) return "confirmado";
  if (doCiclo.includes("enviado")) return "enviado";
  if (doCiclo.includes("reservado") || doCiclo.includes("incerto")) return "incerto";
  if (doCiclo.includes("aberto")) return "aberto";
  return "pendente";
}

export const clienteAvisado = (e: EstadoAviso) => e === "confirmado" || e === "enviado";

export const ROTULO_AVISO: Record<EstadoAviso, string> = {
  pendente: "Avisar no WhatsApp",
  aberto: "WhatsApp aberto, falta confirmar",
  incerto: "Envio sem confirmação",
  enviado: "Cliente avisado (API)",
  confirmado: "Cliente avisado",
};

// ---------------------------------------------------------------------------
// Agenda: choque de horário do mesmo mecânico (item 17). É aviso, não bloqueio.

export type Agendamento = { id: string; inicio: string; duracao_min: number; nome: string; situacao: string };

/** Agendamentos que se sobrepõem ao novo. Terminar às 10h e começar às 10h não é choque. */
export function choquesDeAgenda(novo: { id?: string | null; inicio: string; duracao_min: number }, existentes: Agendamento[]): Agendamento[] {
  const ini = Date.parse(novo.inicio);
  const fim = ini + novo.duracao_min * 60_000;
  return existentes.filter((a) => {
    if (a.id === novo.id || a.situacao === "cancelado" || a.situacao === "faltou") return false;
    const aIni = Date.parse(a.inicio);
    const aFim = aIni + Number(a.duracao_min) * 60_000;
    return aIni < fim && aFim > ini;
  });
}

// ---------------------------------------------------------------------------
// Compras (item 16): cancelar uma compra que outra pessoa já mexeu.

export function mensagemCompraNaoCancelada(situacao: string | null | undefined): string {
  if (situacao === "recebida") return "Não cancelei: essa compra já foi recebida por outra pessoa (estoque e conta a pagar continuam lançados).";
  if (situacao === "cancelada") return "Essa compra já estava cancelada.";
  return "Não deu para cancelar: a compra não foi encontrada. Recarregue a página.";
}
