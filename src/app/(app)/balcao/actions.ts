"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, texto } from "@/lib/campos";
import { LISTA_FORMAS } from "@/lib/dinheiro";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { FormaPagamento, Resultado } from "@/lib/tipos";

export type ItemCarrinho = { produto_id: string; quantidade: number; valor_unitario: number };
export type Pagamento = { forma: FormaPagamento; valor: number; conta_id: string | null };

const UUID = /^[0-9a-f-]{36}$/i;

export async function finalizarVenda(itens: ItemCarrinho[], pagamentos: Pagamento[], clienteId: string | null, desconto: number): Promise<Resultado & { numero?: number }> {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") return { erro: "Só dono e atendente vendem no balcão." };
  const limpos = itens.filter((i) => UUID.test(i.produto_id) && i.quantidade > 0 && i.valor_unitario >= 0);
  const pags = pagamentos.filter((p) => LISTA_FORMAS.includes(p.forma) && p.valor > 0).map((p) => ({ ...p, conta_id: p.conta_id && UUID.test(p.conta_id) ? p.conta_id : null }));
  if (limpos.length === 0) return { erro: "Adicione pelo menos uma peça." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("finalizar_venda", {
    p_itens: limpos,
    p_pagamentos: pags,
    p_cliente: clienteId && UUID.test(clienteId) ? clienteId : null,
    p_desconto: Math.max(desconto || 0, 0),
  });
  if (error) return { erro: erroDoBanco(error) };
  ["/balcao", "/estoque", "/caixa", "/financeiro", "/lancamentos"].forEach((p) => revalidatePath(p));
  return { ok: `Venda #${data} concluída.`, numero: data as number };
}

export async function cancelarVenda(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  if (u.perfil !== "dono") return { erro: "Só o dono cancela vendas." };
  const motivo = texto(form, "motivo");
  if (!motivo || motivo.length < 3) return { erro: "Informe o motivo do cancelamento." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("cancelar_venda", { p_venda: texto(form, "id"), p_motivo: motivo });
  if (error) return { erro: erroDoBanco(error) };
  ["/balcao", "/estoque", "/caixa", "/financeiro", "/lancamentos"].forEach((p) => revalidatePath(p));
  return { ok: "Venda cancelada." };
}
