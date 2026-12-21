"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, numero, texto } from "@/lib/campos";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

/** Ajuste manual: contagem, perda, devolução. Positivo entra, negativo sai. */
export async function ajustarEstoque(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") return { erro: "Só dono e atendente ajustam o estoque." };
  const produto = texto(form, "produto_id");
  const modo = texto(form, "modo");
  const qtd = numero(form, "quantidade");
  if (!produto) return { erro: "Escolha a peça." };
  if (qtd === null || Number.isNaN(qtd)) return { erro: "Informe a quantidade." };

  const supabase = await criarClienteServidor();
  let delta = qtd;
  if (modo === "contagem") {
    const { data } = await supabase.from("produtos").select("estoque_atual").eq("id", produto).single();
    delta = qtd - Number(data?.estoque_atual ?? 0);
    if (delta === 0) return { ok: "O saldo já estava certo." };
  } else if (modo === "saida" || modo === "devolucao_fornecedor") delta = -Math.abs(qtd);
  else delta = Math.abs(qtd);
  if (delta === 0) return { erro: "Quantidade zero." };

  const { error } = await supabase.from("movimentos_estoque").insert({
    produto_id: produto,
    quantidade: delta,
    origem: modo === "devolucao_cliente" || modo === "devolucao_fornecedor" ? "devolucao" : "ajuste",
    observacao:
      texto(form, "observacao") ??
      (modo === "contagem" ? "Contagem" : modo === "devolucao_cliente" ? "Devolução do cliente" : modo === "devolucao_fornecedor" ? "Devolução ao fornecedor" : null),
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/estoque");
  revalidatePath("/catalogo");
  return { ok: `Ajustado (${delta > 0 ? "+" : ""}${String(delta).replace(".", ",")}).` };
}
