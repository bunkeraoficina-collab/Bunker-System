"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, texto } from "@/lib/campos";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

export async function marcarLembrete(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const situacao = texto(form, "situacao");
  if (situacao !== "enviado" && situacao !== "descartado" && situacao !== "pendente") return { erro: "Situação inválida." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("lembretes")
    .update({ situacao, enviado_em: situacao === "enviado" ? new Date().toISOString() : null })
    .eq("id", texto(form, "id")!);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/lembretes");
  revalidatePath("/");
  return {};
}

export async function criarLembrete(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const motoId = texto(form, "moto_id");
  const dataLembrete = texto(form, "data");
  if (!motoId || !dataLembrete) return { erro: "Escolha a moto e a data." };
  const supabase = await criarClienteServidor();
  const { data: moto } = await supabase.from("motos").select("cliente_id").eq("id", motoId).single();
  if (!moto) return { erro: "Moto não encontrada." };
  const { error } = await supabase.from("lembretes").insert({
    tipo: texto(form, "tipo") === "outro" ? "outro" : "revisao",
    data: dataLembrete,
    cliente_id: moto.cliente_id,
    moto_id: motoId,
    mensagem: texto(form, "mensagem"),
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/lembretes");
  return { ok: "Lembrete criado." };
}
