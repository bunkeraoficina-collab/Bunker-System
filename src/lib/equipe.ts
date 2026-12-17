import "server-only";
import { criarClienteServidor } from "@/lib/supabase/server";

/** Pessoas ativas que podem ser responsáveis por uma OS (mecânicos e dono). */
export async function listarMecanicos() {
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("usuarios")
    .select("id, nome, perfil")
    .eq("ativo", true)
    .in("perfil", ["mecanico", "dono"])
    .order("nome");
  return (data ?? []) as { id: string; nome: string; perfil: string }[];
}
