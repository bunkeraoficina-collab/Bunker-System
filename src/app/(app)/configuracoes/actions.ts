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
    bloquear_estoque_negativo: form.get("bloquear_estoque_negativo") === "on",
    dados_oficina: String(form.get("dados_oficina") ?? "").trim(),
    termos_os: String(form.get("termos_os") ?? "").trim(),
  };
  const garantia = Number(form.get("garantia_dias_padrao"));
  const revisao = Number(form.get("revisao_meses"));
  if (Number.isInteger(garantia) && garantia >= 0 && garantia <= 3650) valores.garantia_dias_padrao = garantia;
  if (Number.isInteger(revisao) && revisao >= 0 && revisao <= 36) valores.revisao_meses = revisao;
  const itens = String(form.get("checklist_itens") ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (itens.length > 0) valores.checklist_itens = itens;

  const supabase = await criarClienteServidor();
  for (const [chave, valor] of Object.entries(valores)) {
    const { error } = await supabase.from("configuracoes").update({ valor }).eq("chave", chave);
    if (error) return { erro: "Não deu para salvar as configurações. Tente de novo." };
  }

  revalidatePath("/", "layout");
  return { ok: "Configurações salvas." };
}
