import "server-only";
import { termoBusca } from "@/components/busca";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { OSResumo } from "@/lib/tipos";

export const SELECT_RESUMO =
  "*, clientes(nome, telefone), motos(placa, modelo, marca), mecanico:usuarios!ordens_servico_mecanico_id_fkey(nome)";

/**
 * Filtro de busca para OS: número (#123 ou 123), placa ou nome do cliente.
 * Devolve a expressão para .or() ou null se não houver termo.
 */
export async function filtroBuscaOS(q: string | string[] | undefined): Promise<string | null> {
  const termo = termoBusca(q);
  if (!termo) return null;
  const supabase = await criarClienteServidor();
  const filtros: string[] = [];

  const num = termo.replace(/^#/, "");
  if (/^\d+$/.test(num)) filtros.push(`numero.eq.${num}`);

  const placaLimpa = termo.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const [{ data: motos }, { data: clientes }] = await Promise.all([
    placaLimpa
      ? supabase.from("motos").select("id").ilike("placa", `%${placaLimpa}%`).limit(50)
      : Promise.resolve({ data: [] as { id: string }[] }),
    supabase.from("clientes").select("id").ilike("nome", `%${termo}%`).limit(50),
  ]);
  if (motos?.length) filtros.push(`moto_id.in.(${motos.map((m) => m.id).join(",")})`);
  if (clientes?.length) filtros.push(`cliente_id.in.(${clientes.map((c) => c.id).join(",")})`);

  // Nada bate: filtro impossível, para a lista vir vazia.
  return filtros.length ? filtros.join(",") : "numero.eq.-1";
}

export type { OSResumo };
