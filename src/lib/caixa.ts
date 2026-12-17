import "server-only";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Caixa } from "@/lib/tipos";

/** Caixa do dia aberto (ou null). */
export async function caixaAberto(): Promise<Caixa | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("caixas").select("*").is("fechado_em", null).maybeSingle<Caixa>();
  return data ?? null;
}

export async function categoriaPorNome(tipo: "entrada" | "saida", nome: string): Promise<string | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("categorias").select("id").eq("tipo", tipo).eq("nome", nome).maybeSingle();
  return data?.id ?? null;
}
