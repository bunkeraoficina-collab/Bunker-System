"use server";

import { consultarPlaca, consultaPlacaAtiva, limparPlaca, placaValida, type DadosPlaca } from "@/lib/placa/consulta";
import { usuarioAtual } from "@/lib/sessao";
import { dentroDoLimite } from "@/lib/seguranca/limite";
import { criarClienteServidor } from "@/lib/supabase/server";

export type ResultadoPlaca =
  | { ok: true; dados: DadosPlaca; origem: "cadastro" | "consulta" }
  | { ok: false; mensagem: string };

/**
 * Preenche marca, modelo, ano e cor a partir da placa.
 * Primeiro olha as motos já cadastradas (grátis); só depois chama o serviço pago.
 */
export async function buscarDadosDaPlaca(placaDigitada: string): Promise<ResultadoPlaca> {
  const usuario = await usuarioAtual();
  const placa = limparPlaca(placaDigitada ?? "");
  if (!placaValida(placa)) return { ok: false, mensagem: "Digite a placa completa para buscar." };

  const supabase = await criarClienteServidor();
  const { data: existente } = await supabase
    .from("motos")
    .select("marca, modelo, ano, cor")
    .eq("placa", placa)
    .limit(1)
    .maybeSingle();
  if (existente) {
    return {
      ok: true,
      origem: "cadastro",
      dados: { marca: existente.marca, modelo: existente.modelo, ano: existente.ano, cor: existente.cor },
    };
  }

  if (!consultaPlacaAtiva()) {
    return { ok: false, mensagem: "A consulta automática ainda não foi ligada. Preencha à mão." };
  }
  // Consulta paga: limite por usuário para ninguém gastar créditos em massa.
  if (!(await dentroDoLimite("consulta", usuario.id))) {
    return { ok: false, mensagem: "Muitas consultas seguidas. Espere um pouco ou preencha à mão." };
  }
  const r = await consultarPlaca(placa);
  return r.ok ? { ok: true, origem: "consulta", dados: r.dados } : { ok: false, mensagem: r.mensagem };
}
