"use server";

import { revalidatePath } from "next/cache";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export type Resultado = { ok?: string; erro?: string };

export async function salvarConfiguracoes(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();

  const nome = String(form.get("nome_oficina") ?? "").trim();
  if (!nome) return { erro: "O nome da oficina não pode ficar vazio." };

  const valores: Record<string, unknown> = {
    nome_oficina: nome,
    checklist_entrada_ativo: form.get("checklist_entrada_ativo") === "on",
    fotos_os_ativo: form.get("fotos_os_ativo") === "on",
  };

  const supabase = await criarClienteServidor();
  for (const [chave, valor] of Object.entries(valores)) {
    const { error } = await supabase.from("configuracoes").update({ valor }).eq("chave", chave);
    if (error) return { erro: `Não deu para salvar ${chave}: ${error.message}` };
  }

  revalidatePath("/", "layout");
  return { ok: "Configurações salvas." };
}
