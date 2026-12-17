"use server";

import { revalidatePath } from "next/cache";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

const UUID = /^[0-9a-f-]{36}$/i;

/** O cliente responde o orçamento pelo link: itens desmarcados viram "recusado". */
export async function responderOrcamento(_: Resultado, form: FormData): Promise<Resultado> {
  const token = String(form.get("token") ?? "");
  if (!UUID.test(token)) return { erro: "Link inválido." };
  const recusados = form.getAll("recusado").map(String).filter((v) => UUID.test(v));
  const nome = String(form.get("nome") ?? "").slice(0, 120);
  if (!nome.trim()) return { erro: "Escreva seu nome para confirmar." };

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("responder_os_publica", { p_token: token, p_recusados: recusados, p_nome: nome });
  if (error) return { erro: error.message.includes("respondido") ? "Esse orçamento já foi respondido." : "Não deu para enviar. Tente de novo." };
  revalidatePath(`/o/${token}`);
  return { ok: data === "aprovou" ? "Pronto! A oficina já recebeu sua aprovação." : "Resposta enviada. A oficina vai entrar em contato." };
}
