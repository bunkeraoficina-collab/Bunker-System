"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco } from "@/lib/campos";
import type { LinhaImportada } from "@/lib/importacao";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { FormaPagamento } from "@/lib/tipos";

const UUID = /^[0-9a-f-]{36}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

function forma(texto: string | null): FormaPagamento | null {
  if (!texto) return null;
  const s = sem(texto);
  if (s.includes("pix")) return "pix";
  if (s.includes("dinheiro") || s.includes("especie")) return "dinheiro";
  if (s.includes("debito")) return "debito";
  if (s.includes("credito") || s.includes("cartao")) return "credito";
  if (s.includes("boleto")) return "boleto";
  if (s.includes("transf") || s.includes("ted") || s.includes("doc")) return "transferencia";
  return "outro";
}

/** Grava um lote de linhas da planilha. O navegador manda em lotes de até 500, todos com o mesmo id de importação. */
export async function importarLote(
  importacaoId: string,
  arquivo: string,
  linhas: LinhaImportada[],
  criarCategorias: boolean,
): Promise<{ ok?: number; erro?: string }> {
  await exigirDono();
  if (!UUID.test(importacaoId)) return { erro: "Importação inválida." };
  if (!Array.isArray(linhas) || linhas.length === 0 || linhas.length > 500) return { erro: "Lote inválido." };

  const validas = linhas.filter(
    (l) =>
      (l.tipo === "entrada" || l.tipo === "saida") &&
      typeof l.descricao === "string" &&
      Number.isFinite(l.valor) && l.valor > 0 &&
      DATA.test(l.vencimento) &&
      (l.pago_em === null || DATA.test(l.pago_em)),
  );
  if (validas.length !== linhas.length) return { erro: "Algumas linhas chegaram com dados inválidos. Recarregue a página e tente de novo." };

  const supabase = await criarClienteServidor();
  const { data: cats } = await supabase.from("categorias").select("id, nome, tipo");
  const mapa = new Map((cats ?? []).map((c) => [`${c.tipo}:${sem(c.nome)}`, c.id as string]));

  if (criarCategorias) {
    const novas = new Map<string, { nome: string; tipo: string }>();
    validas.forEach((l) => {
      if (l.categoria && !mapa.has(`${l.tipo}:${sem(l.categoria)}`)) novas.set(`${l.tipo}:${sem(l.categoria)}`, { nome: l.categoria.slice(0, 80), tipo: l.tipo });
    });
    if (novas.size > 0) {
      const { data: criadas, error } = await supabase.from("categorias").insert([...novas.values()]).select("id, nome, tipo");
      if (error) return { erro: erroDoBanco(error) };
      (criadas ?? []).forEach((c) => mapa.set(`${c.tipo}:${sem(c.nome)}`, c.id));
    }
  }

  const { error } = await supabase.from("lancamentos").insert(
    validas.map((l) => ({
      tipo: l.tipo,
      descricao: l.descricao.slice(0, 300),
      valor: l.valor,
      vencimento: l.vencimento,
      pago_em: l.pago_em,
      categoria_id: l.categoria ? (mapa.get(`${l.tipo}:${sem(l.categoria)}`) ?? null) : null,
      forma: forma(l.forma),
      origem: "importacao",
      importacao_id: importacaoId,
      observacoes: `Importado de ${arquivo.slice(0, 120)}`,
    })),
  );
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/financeiro");
  revalidatePath("/lancamentos");
  return { ok: validas.length };
}

/** Apaga tudo de uma importação (para refazer com outro mapeamento). */
export async function desfazerImportacao(_: unknown, form: FormData): Promise<{ ok?: string; erro?: string }> {
  await exigirDono();
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) return { erro: "Importação inválida." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("lancamentos").delete({ count: "exact" }).eq("importacao_id", id);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/financeiro");
  revalidatePath("/lancamentos");
  revalidatePath("/financeiro/importar");
  return { ok: `${count ?? 0} lançamento(s) apagado(s).` };
}
