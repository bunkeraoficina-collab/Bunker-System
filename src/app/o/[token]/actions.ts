"use server";

import { revalidatePath } from "next/cache";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";
import { dentroDoLimite, ipDoPedido } from "@/lib/seguranca/limite";

const MUITAS = { erro: "Muitas tentativas. Espere um pouco e tente de novo." };

const UUID = /^[0-9a-f-]{36}$/i;

/** O cliente responde o orçamento pelo link: itens desmarcados viram "recusado". */
export async function responderOrcamento(_: Resultado, form: FormData): Promise<Resultado> {
  const token = String(form.get("token") ?? "");
  if (!UUID.test(token)) return { erro: "Link inválido." };
  if (!(await dentroDoLimite("publico", await ipDoPedido()))) return MUITAS;
  const recusados = form.getAll("recusado").map(String).filter((v) => UUID.test(v)).slice(0, 500);
  const nome = String(form.get("nome") ?? "").slice(0, 120);
  if (!nome.trim()) return { erro: "Escreva seu nome para confirmar." };

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("responder_os_publica", { p_token: token, p_recusados: recusados, p_nome: nome });
  if (error) return { erro: error.message.includes("respondido") ? "Esse orçamento já foi respondido." : "Não deu para enviar. Tente de novo." };
  revalidatePath(`/o/${token}`);
  return { ok: data === "aprovou" ? "Pronto! A oficina já recebeu sua aprovação." : "Resposta enviada. A oficina vai entrar em contato." };
}

export async function avaliarServico(token: string, nota: number, comentario: string): Promise<Resultado> {
  if (!UUID.test(token)) return { erro: "Link inválido." };
  if (!Number.isInteger(nota) || nota < 0 || nota > 10) return { erro: "Escolha uma nota de 0 a 10." };
  if (typeof comentario !== "string") return { erro: "Comentário inválido." };
  if (!(await dentroDoLimite("publico", await ipDoPedido()))) return MUITAS;
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("avaliar_os_publica", { p_token: token, p_nota: nota, p_comentario: comentario.slice(0, 1000) });
  if (error) return { erro: "Não deu para enviar. Tente de novo." };
  return { ok: "Obrigado! Sua avaliação ajuda muito a Bunker." };
}
