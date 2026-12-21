"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, inteiro, numero, texto } from "@/lib/campos";
import { exigirDono, usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

const UUID = /^[0-9a-f-]{36}$/i;

async function exigirBalcao() {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") throw new Error("Só dono e atendente.");
  return u;
}

function revalidar(id?: string) {
  revalidatePath("/estoque", "layout");
  if (id) revalidatePath(`/estoque/inventario/${id}`);
  revalidatePath("/catalogo");
}

export async function abrirInventario(_: Resultado, form: FormData): Promise<Resultado & { id?: string }> {
  await exigirBalcao();
  const escopo = texto(form, "escopo") ?? "alto_giro";
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("abrir_inventario", {
    p_titulo: texto(form, "titulo") ?? "Inventário",
    p_escopo: escopo,
    p_limite: inteiro(form, "limite") ?? 50,
    p_local: texto(form, "local"),
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidar(String(data));
  return { ok: "Inventário aberto. Clique nele na lista para começar a contar.", id: String(data) };
}

/** Contagem cega: a resposta só diz se precisa de conferência, sem mostrar o saldo do sistema. */
export async function contarItem(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirBalcao();
  const item = texto(form, "item");
  const qtd = numero(form, "quantidade");
  if (!item || !UUID.test(item)) return { erro: "Item inválido." };
  if (qtd === null || Number.isNaN(qtd) || qtd < 0) return { erro: "Informe quanto tem (zero ou mais)." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("contar_item", { p_item: item, p_quantidade: qtd });
  if (error) return { erro: erroDoBanco(error) };
  revalidar(texto(form, "inventario") ?? undefined);
  if (data === "conferir") return { ok: "Salvo. Deu diferença: outra pessoa precisa conferir esta peça." };
  if (data === "diferenca") return { ok: "Conferido. A diferença se confirmou." };
  return { ok: "Salvo." };
}

export async function recontarItem(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const item = texto(form, "item");
  if (!item || !UUID.test(item)) return { erro: "Item inválido." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("recontar_item", { p_item: item });
  if (error) return { erro: erroDoBanco(error) };
  revalidar(texto(form, "inventario") ?? undefined);
  return { ok: "Contagens apagadas: conte de novo." };
}

export async function concluirInventario(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const id = texto(form, "inventario");
  if (!id || !UUID.test(id)) return { erro: "Inventário inválido." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("concluir_inventario", { p_inventario: id, p_motivo: texto(form, "motivo") ?? "" });
  if (error) return { erro: erroDoBanco(error) };
  revalidar(id);
  const r = data as { ajustes: number; valor: number; nao_contadas: number };
  const valor = Number(r.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return { ok: `Concluído: ${r.ajustes} ajuste(s), ${valor} em custo.${r.nao_contadas ? ` ${r.nao_contadas} peça(s) não contada(s) ficaram como estavam.` : ""}` };
}

export async function cancelarInventario(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const id = texto(form, "inventario");
  if (!id || !UUID.test(id)) return { erro: "Inventário inválido." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("cancelar_inventario", { p_inventario: id, p_motivo: texto(form, "motivo") ?? "" });
  if (error) return { erro: erroDoBanco(error) };
  revalidar(id);
  return { ok: "Inventário cancelado. Nenhum saldo mudou." };
}
