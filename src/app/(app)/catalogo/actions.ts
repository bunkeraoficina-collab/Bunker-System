"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, inteiro, marcado, numero, texto } from "@/lib/campos";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

export async function salvarProduto(_: Resultado, form: FormData): Promise<Resultado> {
  const usuario = await usuarioAtual();
  const id = texto(form, "id");
  const dados: Record<string, unknown> = {
    codigo: texto(form, "codigo"),
    descricao: texto(form, "descricao"),
    marca: texto(form, "marca"),
    preco_venda: numero(form, "preco_venda") ?? 0,
    estoque_minimo: numero(form, "estoque_minimo") ?? 0,
    ativo: id ? marcado(form, "ativo") : true,
  };
  // Custo só é mostrado e alterado pelo dono.
  if (usuario.perfil === "dono") dados.custo = numero(form, "custo") ?? 0;

  if (!dados.descricao) return { erro: "A descrição é obrigatória." };
  if (Object.values(dados).some((v) => typeof v === "number" && Number.isNaN(v))) {
    return { erro: "Confira os valores numéricos." };
  }

  const estoque = numero(form, "estoque_atual");
  if (Number.isNaN(estoque)) return { erro: "Confira o estoque." };

  const supabase = await criarClienteServidor();
  let produtoId = id;
  let anterior = 0;
  if (id) {
    const { data: atual } = await supabase.from("produtos").select("estoque_atual").eq("id", id).single();
    anterior = Number(atual?.estoque_atual ?? 0);
    const { error } = await supabase.from("produtos").update(dados).eq("id", id);
    if (error) return { erro: erroDoBanco(error) };
  } else {
    const { data, error } = await supabase.from("produtos").insert(dados).select("id").single();
    if (error) return { erro: erroDoBanco(error) };
    produtoId = data.id;
  }

  // O saldo muda só por movimento de estoque, para ficar tudo no histórico.
  if (estoque !== null && estoque !== anterior && usuario.perfil !== "mecanico") {
    const { error } = await supabase.from("movimentos_estoque").insert({
      produto_id: produtoId,
      quantidade: estoque - anterior,
      origem: "ajuste",
      observacao: id ? "Ajuste pelo cadastro da peça" : "Estoque inicial",
    });
    if (error) return { erro: `Peça salva, mas o estoque não foi ajustado: ${erroDoBanco(error)}` };
  }
  revalidatePath("/catalogo");
  revalidatePath("/estoque");
  return { ok: id ? "Peça salva." : "Peça cadastrada." };
}

export async function salvarServico(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id");
  const dados = {
    descricao: texto(form, "descricao"),
    preco: numero(form, "preco") ?? 0,
    tempo_estimado_min: inteiro(form, "tempo_estimado_min"),
    ativo: id ? marcado(form, "ativo") : true,
  };
  if (!dados.descricao) return { erro: "A descrição é obrigatória." };
  if (Number.isNaN(dados.preco) || Number.isNaN(dados.tempo_estimado_min)) {
    return { erro: "Confira o preço e o tempo." };
  }

  const supabase = await criarClienteServidor();
  const { error } = id
    ? await supabase.from("servicos").update(dados).eq("id", id)
    : await supabase.from("servicos").insert(dados);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/catalogo");
  return { ok: id ? "Serviço salvo." : "Serviço cadastrado." };
}
