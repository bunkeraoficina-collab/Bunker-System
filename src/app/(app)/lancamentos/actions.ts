"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { erroDoBanco, inteiro, marcado, numero, texto } from "@/lib/campos";
import { centavos, dividirEmParcelas, hojeISO, LISTA_FORMAS, somarMeses } from "@/lib/dinheiro";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { FormaPagamento, Resultado } from "@/lib/tipos";

function revalidar() {
  revalidatePath("/lancamentos");
  revalidatePath("/financeiro");
  revalidatePath("/caixa");
}

function lerLancamento(form: FormData) {
  const forma = texto(form, "forma") as FormaPagamento | null;
  const pago = marcado(form, "pago");
  return {
    tipo: texto(form, "tipo") === "entrada" ? "entrada" : "saida",
    descricao: texto(form, "descricao"),
    valor: numero(form, "valor"),
    vencimento: texto(form, "vencimento") ?? hojeISO(),
    pago_em: pago ? (texto(form, "pago_em") ?? hojeISO()) : null,
    categoria_id: texto(form, "categoria_id"),
    conta_id: texto(form, "conta_id"),
    forma: forma && LISTA_FORMAS.includes(forma) ? forma : null,
    fornecedor_id: texto(form, "fornecedor_id"),
    observacoes: texto(form, "observacoes"),
  };
}

export async function criarLancamento(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const l = lerLancamento(form);
  if (!l.descricao) return { erro: "Descreva o lançamento." };
  if (!l.valor || Number.isNaN(l.valor) || l.valor <= 0) return { erro: "Informe o valor." };
  const parcelas = Math.min(Math.max(inteiro(form, "parcelas") ?? 1, 1), 60);
  if (parcelas > centavos(l.valor)) return { erro: `Não dá para dividir esse valor em ${parcelas} parcelas (cada uma precisa ter pelo menos R$ 0,01).` };

  const valores = dividirEmParcelas(l.valor, parcelas);
  const linhas = valores.map((valor, i) => ({
    ...l,
    valor,
    descricao: parcelas > 1 ? `${l.descricao} (${i + 1}/${parcelas})` : l.descricao,
    vencimento: somarMeses(l.vencimento, i),
    pago_em: i === 0 ? l.pago_em : null,
    parcela: parcelas > 1 ? i + 1 : null,
    parcelas: parcelas > 1 ? parcelas : null,
    origem: "manual",
  }));

  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("lancamentos").insert(linhas);
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  return { ok: parcelas > 1 ? `${parcelas} parcelas lançadas.` : "Lançado." };
}

export async function salvarLancamento(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const id = texto(form, "id")!;
  const l = lerLancamento(form);
  if (!l.descricao) return { erro: "Descreva o lançamento." };
  if (!l.valor || Number.isNaN(l.valor) || l.valor <= 0) return { erro: "Informe o valor." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("lancamentos").update(l).eq("id", id);
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  return { ok: "Salvo." };
}

/** Dá baixa (marca como pago hoje) ou reabre. */
export async function baixarLancamento(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const id = texto(form, "id")!;
  const pagar = texto(form, "acao") !== "reabrir";
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("lancamentos").update({ pago_em: pagar ? hojeISO() : null }).eq("id", id);
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  return {};
}

export async function apagarLancamento(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const id = texto(form, "id")!;
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("lancamentos").delete().eq("id", id);
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  if (texto(form, "voltar")) redirect("/lancamentos");
  return {};
}

export async function salvarFixo(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const id = texto(form, "id");
  const dados = {
    descricao: texto(form, "descricao"),
    tipo: texto(form, "tipo") === "entrada" ? "entrada" : "saida",
    valor: numero(form, "valor"),
    dia_vencimento: inteiro(form, "dia_vencimento"),
    categoria_id: texto(form, "categoria_id"),
    conta_id: texto(form, "conta_id"),
    fornecedor_id: texto(form, "fornecedor_id"),
    ativo: id ? marcado(form, "ativo") : true,
  };
  if (!dados.descricao) return { erro: "Descreva o lançamento fixo." };
  if (!dados.valor || Number.isNaN(dados.valor) || dados.valor <= 0) return { erro: "Informe o valor." };
  if (!dados.dia_vencimento || dados.dia_vencimento < 1 || dados.dia_vencimento > 31) return { erro: "Dia do vencimento entre 1 e 31." };
  const supabase = await criarClienteServidor();
  const { error } = id
    ? await supabase.from("lancamentos_fixos").update(dados).eq("id", id)
    : await supabase.from("lancamentos_fixos").insert(dados);
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  return { ok: id ? "Salvo." : "Fixo cadastrado." };
}

export async function apagarFixo(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("lancamentos_fixos").delete().eq("id", texto(form, "id")!);
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  return {};
}

/** Cria as contas do mês a partir dos fixos (não duplica se rodar de novo). */
export async function gerarFixos(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const mes = texto(form, "mes") ?? hojeISO().slice(0, 7);
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("gerar_lancamentos_fixos", { p_mes: `${mes}-01` });
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  return { ok: data ? `${data} lançamento(s) criado(s) para ${mes.split("-").reverse().join("/")}.` : "Nada novo: os fixos desse mês já estavam lançados." };
}

/** Dá baixa de uma vez nas contas a pagar em aberto até uma data (e de um fornecedor, se escolhido).
 *  Só confirma se o conjunto ainda é o da prévia (mesma quantidade e soma), conferido no banco. */
export async function baixarEmLote(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const ate = texto(form, "ate");
  if (!ate || !/^\d{4}-\d{2}-\d{2}$/.test(ate)) return { erro: "Informe até que data de vencimento." };
  const quantidade = inteiro(form, "quantidade");
  const total = numero(form, "total");
  if (!quantidade || quantidade <= 0 || total === null || Number.isNaN(total)) return { erro: "Veja a prévia antes de confirmar." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("baixar_em_lote", {
    p_ate: ate,
    p_fornecedor: texto(form, "fornecedor_id"),
    p_quantidade: quantidade,
    p_total: total,
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  const r = data as { quantidade: number; total: number };
  return { ok: `${r.quantidade} contas pagas, total R$ ${Number(r.total).toFixed(2).replace(".", ",")}.` };
}

/** Reabre todas as contas pagas por um lote (as que ainda estão pagas por ele). */
export async function desfazerBaixaLote(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("desfazer_baixa_lote", { p_lote: texto(form, "id") });
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  return { ok: `${data} conta(s) reabertas.` };
}
