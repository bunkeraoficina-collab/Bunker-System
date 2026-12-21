"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, texto } from "@/lib/campos";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Lança a comissão do período como conta a pagar. O banco (lancar_comissao) congela o percentual
 *  e a base de cada serviço e não deixa o mesmo serviço entrar em duas comissões. */
export async function lancarComissao(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const mecanico = texto(form, "mecanico_id");
  const de = texto(form, "de");
  const ate = texto(form, "ate");
  if (!mecanico || !de || !ate || !DATA.test(de) || !DATA.test(ate)) return { erro: "Período ou mecânico inválido." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("lancar_comissao", { p_mecanico: mecanico, p_de: de, p_ate: ate, p_vencimento: texto(form, "vencimento") });
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/comissoes");
  revalidatePath("/lancamentos");
  revalidatePath("/financeiro");
  const r = data as { servicos: number; valor: number };
  return { ok: `Lançada em contas a pagar: R$ ${Number(r.valor).toFixed(2).replace(".", ",")} (${r.servicos} serviço(s)).` };
}
