"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, texto } from "@/lib/campos";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

const UUID = /^[0-9a-f-]{36}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Marca como recebido (caiu na conta). Vários de uma vez: ids separados por vírgula. */
export async function liquidarRecebiveis(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const ids = (texto(form, "ids") ?? "").split(",").filter((x) => UUID.test(x));
  const dia = texto(form, "data");
  if (ids.length === 0) return { erro: "Nada para marcar." };
  if (dia && !DATA.test(dia)) return { erro: "Data inválida." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("liquidar_recebiveis", { p_ids: ids, p_data: dia || null });
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/financeiro/recebiveis");
  return { ok: Number(data) ? `${data} marcado(s) como recebido.` : "Já estava marcado." };
}

export async function reabrirRecebivel(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const id = texto(form, "id");
  if (!id || !UUID.test(id)) return { erro: "Recebível inválido." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("reabrir_recebivel", { p_id: id });
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/financeiro/recebiveis");
  return { ok: "Voltou para previsto." };
}
