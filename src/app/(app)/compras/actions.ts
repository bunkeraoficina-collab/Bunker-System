"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { erroDoBanco, inteiro, marcado, numero, texto } from "@/lib/campos";
import { LISTA_FORMAS } from "@/lib/dinheiro";
import { mensagemCompraNaoCancelada } from "@/lib/regras";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { FormaPagamento, Resultado } from "@/lib/tipos";

async function exigirBalcao() {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") throw new Error("Só dono e atendente mexem em compras.");
}

function revalidar(id?: string) {
  revalidatePath("/compras");
  if (id) revalidatePath(`/compras/${id}`);
}

export async function criarCompra(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("compras")
    .insert({ fornecedor_id: texto(form, "fornecedor_id"), numero_nota: texto(form, "numero_nota"), data: texto(form, "data") ?? undefined })
    .select("id")
    .single();
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  redirect(`/compras/${data.id}`);
}

export async function salvarCompra(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const id = texto(form, "id")!;
  const frete = numero(form, "frete") ?? 0;
  if (Number.isNaN(frete) || frete < 0) return { erro: "Frete inválido." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("compras")
    .update({ fornecedor_id: texto(form, "fornecedor_id"), numero_nota: texto(form, "numero_nota"), data: texto(form, "data"), frete, observacoes: texto(form, "observacoes") })
    .eq("id", id);
  if (error) return { erro: erroDoBanco(error) };
  revalidar(id);
  return { ok: "Salvo." };
}

export async function adicionarItemCompra(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const compra = texto(form, "compra_id")!;
  const produto = texto(form, "produto_id");
  const quantidade = numero(form, "quantidade");
  const custo = numero(form, "custo_unitario");
  if (!produto) return { erro: "Escolha a peça." };
  if (!quantidade || Number.isNaN(quantidade) || quantidade <= 0) return { erro: "Quantidade inválida." };
  if (custo === null || Number.isNaN(custo) || custo < 0) return { erro: "Custo inválido." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("itens_compra").insert({ compra_id: compra, produto_id: produto, quantidade, custo_unitario: custo });
  if (error) return { erro: erroDoBanco(error) };
  revalidar(compra);
  return { ok: "Item adicionado." };
}

export async function removerItemCompra(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("itens_compra").delete().eq("id", texto(form, "id")!);
  if (error) return { erro: erroDoBanco(error) };
  revalidar(texto(form, "compra_id") ?? undefined);
  return {};
}

export async function receberCompra(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const id = texto(form, "id")!;
  const forma = texto(form, "forma") as FormaPagamento | null;
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("receber_compra", {
    p_compra: id,
    p_vencimento: texto(form, "vencimento"),
    p_parcelas: Math.min(Math.max(inteiro(form, "parcelas") ?? 1, 1), 24),
    p_pago: marcado(form, "pago"),
    p_forma: forma && LISTA_FORMAS.includes(forma) ? forma : null,
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidar(id);
  revalidatePath("/estoque");
  revalidatePath("/lancamentos");
  revalidatePath("/financeiro");
  return { ok: "Compra recebida: peças no estoque e conta a pagar lançada." };
}

export async function cancelarCompra(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const id = texto(form, "id")!;
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("compras")
    .update({ situacao: "cancelada" })
    .eq("id", id)
    .eq("situacao", "aberta")
    .select("id");
  if (error) return { erro: erroDoBanco(error) };
  revalidar(id);
  if (!data?.length) {
    // Ninguém foi alterado: outra pessoa recebeu ou cancelou antes. Mostra a situação real.
    const { data: atual } = await supabase.from("compras").select("situacao").eq("id", id).maybeSingle();
    return { erro: mensagemCompraNaoCancelada(atual?.situacao) };
  }
  return { ok: "Compra cancelada." };
}
