"use server";

import { revalidatePath } from "next/cache";
import { categoriaPorNome } from "@/lib/caixa";
import { erroDoBanco, numero, texto } from "@/lib/campos";
import { hojeISO } from "@/lib/dinheiro";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

/** Lança a comissão do período como conta a pagar. */
export async function lancarComissao(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const valor = numero(form, "valor");
  if (!valor || Number.isNaN(valor) || valor <= 0) return { erro: "Sem comissão para lançar." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("lancamentos").insert({
    tipo: "saida",
    descricao: texto(form, "descricao") ?? "Comissão",
    valor: Math.round(valor * 100) / 100,
    categoria_id: await categoriaPorNome("saida", "Comissões"),
    vencimento: texto(form, "vencimento") ?? hojeISO(),
    origem: "manual",
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/lancamentos");
  revalidatePath("/financeiro");
  return { ok: "Lançada em contas a pagar." };
}
