"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { erroDoBanco, marcado, numero, texto } from "@/lib/campos";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

async function exigirBalcao() {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") throw new Error("Só dono e atendente montam kits.");
}

export async function salvarKit(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const id = texto(form, "id");
  const dados = { nome: texto(form, "nome"), modelos: texto(form, "modelos"), observacoes: texto(form, "observacoes"), ativo: id ? marcado(form, "ativo") : true };
  if (!dados.nome) return { erro: "Dê um nome ao kit." };
  const supabase = await criarClienteServidor();
  if (id) {
    const { error } = await supabase.from("kits").update(dados).eq("id", id);
    if (error) return { erro: erroDoBanco(error) };
    revalidatePath("/kits");
    revalidatePath(`/kits/${id}`);
    return { ok: "Salvo." };
  }
  const { data, error } = await supabase.from("kits").insert(dados).select("id").single();
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/kits");
  redirect(`/kits/${data.id}`);
}

export async function adicionarItemKit(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const kit = texto(form, "kit_id")!;
  const item = texto(form, "item") ?? "";
  const [tipo, refId] = item.split(":");
  const quantidade = numero(form, "quantidade") ?? 1;
  if (!refId || (tipo !== "p" && tipo !== "s")) return { erro: "Escolha a peça ou o serviço." };
  if (Number.isNaN(quantidade) || quantidade <= 0) return { erro: "Quantidade inválida." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("itens_kit").insert({
    kit_id: kit,
    tipo: tipo === "p" ? "peca" : "servico",
    produto_id: tipo === "p" ? refId : null,
    servico_id: tipo === "s" ? refId : null,
    quantidade,
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath(`/kits/${kit}`);
  return { ok: "Adicionado." };
}

export async function removerItemKit(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("itens_kit").delete().eq("id", texto(form, "id")!);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath(`/kits/${texto(form, "kit_id")}`);
  return {};
}

/** Copia as peças e serviços do kit para a OS, com os preços de hoje. */
export async function aplicarKit(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const osId = texto(form, "os_id")!;
  const kitId = texto(form, "kit_id");
  if (!kitId) return { erro: "Escolha o kit." };
  const supabase = await criarClienteServidor();
  const { data: itens } = await supabase
    .from("itens_kit")
    .select("tipo, quantidade, produto_id, servico_id, produtos(descricao, preco_venda), servicos(descricao, preco)")
    .eq("kit_id", kitId);
  if (!itens?.length) return { erro: "Esse kit está vazio." };
  type Linha = { tipo: string; quantidade: number; produto_id: string | null; servico_id: string | null; produtos: { descricao: string; preco_venda: number } | null; servicos: { descricao: string; preco: number } | null };
  const linhas = (itens as unknown as Linha[]).map((i) => ({
    os_id: osId,
    tipo: i.tipo,
    produto_id: i.produto_id,
    servico_id: i.servico_id,
    descricao: i.produtos?.descricao ?? i.servicos?.descricao ?? "Item do kit",
    quantidade: i.quantidade,
    valor_unitario: i.produtos?.preco_venda ?? i.servicos?.preco ?? 0,
  }));
  const { error } = await supabase.from("itens_os").insert(linhas);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath(`/os/${osId}`);
  revalidatePath("/quadro");
  return { ok: `${linhas.length} itens adicionados.` };
}
