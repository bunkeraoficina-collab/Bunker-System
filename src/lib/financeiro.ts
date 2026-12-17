import "server-only";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Categoria, Conta, Fornecedor } from "@/lib/tipos";

/** Listas usadas nos formulários do financeiro. */
export async function listasFinanceiro() {
  const supabase = await criarClienteServidor();
  const [{ data: categorias }, { data: contas }, { data: fornecedores }] = await Promise.all([
    supabase.from("categorias").select("*").eq("ativo", true).order("nome"),
    supabase.from("contas").select("*").eq("ativo", true).order("nome"),
    supabase.from("fornecedores").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  return {
    categorias: (categorias ?? []) as Categoria[],
    contas: (contas ?? []) as Conta[],
    fornecedores: (fornecedores ?? []) as Pick<Fornecedor, "id" | "nome">[],
  };
}

/** Situação de um lançamento: pago, atrasado ou em aberto. */
export function situacaoLancamento(l: { pago_em: string | null; vencimento: string }, hoje: string) {
  if (l.pago_em) return "pago" as const;
  return l.vencimento < hoje ? ("atrasado" as const) : ("aberto" as const);
}
