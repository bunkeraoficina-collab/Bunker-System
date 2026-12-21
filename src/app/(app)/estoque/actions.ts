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
  if (modo === "contagem") {
    // A diferença é calculada no banco, com a peça travada: se a leitura falhar, nada é gravado.
    if (qtd < 0) return { erro: "A contagem não pode ser negativa." };
    const { data, error } = await supabase.rpc("ajustar_estoque_para", {
      p_produto: produto,
      p_saldo: qtd,
      p_observacao: texto(form, "observacao") ?? "Contagem",
    });
    if (error) return { erro: erroDoBanco(error) };
    const diferenca = Number(data);
    revalidatePath("/estoque");
    revalidatePath("/catalogo");
    if (!diferenca) return { ok: "O saldo já estava certo." };
    return { ok: `Contagem salva (${diferenca > 0 ? "+" : ""}${String(diferenca).replace(".", ",")}).` };
  }
  let delta = qtd;
  if (modo === "saida" || modo === "devolucao_fornecedor") delta = -Math.abs(qtd);
  else delta = Math.abs(qtd);
  if (delta === 0) return { erro: "Quantidade zero." };

  const { error } = await supabase.from("movimentos_estoque").insert({
    produto_id: produto,
    quantidade: delta,
    origem: modo === "devolucao_cliente" || modo === "devolucao_fornecedor" ? "devolucao" : "ajuste",
    observacao:
      texto(form, "observacao") ??
      (modo === "devolucao_cliente" ? "Devolução do cliente" : modo === "devolucao_fornecedor" ? "Devolução ao fornecedor" : null),
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/estoque");
  revalidatePath("/catalogo");
  return { ok: `Ajustado (${delta > 0 ? "+" : ""}${String(delta).replace(".", ",")}).` };
}
