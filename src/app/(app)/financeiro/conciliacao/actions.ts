"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, texto } from "@/lib/campos";
import type { LinhaExtrato } from "@/lib/extrato";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

const UUID = /^[0-9a-f-]{36}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

function revalidar() {
  revalidatePath("/financeiro", "layout");
  revalidatePath("/lancamentos");
}

/** Grava o extrato lido no navegador e roda o casamento automático no banco. */
export async function importarExtrato(entrada: {
  conta: string; arquivo: string; formato: "ofx" | "csv"; inicio: string | null; fim: string | null; saldoFinal: number | null; linhas: LinhaExtrato[];
}): Promise<{ ok?: string; erro?: string }> {
  await exigirDono();
  const { conta, arquivo, formato, inicio, fim, saldoFinal, linhas } = entrada;
  if (!UUID.test(conta)) return { erro: "Escolha a conta do extrato." };
  if (formato !== "ofx" && formato !== "csv") return { erro: "Formato inválido." };
  if (!Array.isArray(linhas) || linhas.length === 0) return { erro: "O extrato não tem lançamentos." };
  if (linhas.length > 10000) return { erro: "Extrato grande demais (máximo 10.000 linhas). Divida o período." };
  const validas = linhas.every((l) => DATA.test(l.data) && Number.isFinite(l.valor) && l.valor !== 0 && typeof l.chave === "string" && l.chave.length > 0);
  if (!validas) return { erro: "Algumas linhas chegaram com dados inválidos. Recarregue a página e tente de novo." };

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("importar_extrato", {
    p_conta: conta,
    p_arquivo: arquivo.slice(0, 200) || "extrato",
    p_formato: formato,
    p_inicio: inicio && DATA.test(inicio) ? inicio : null,
    p_fim: fim && DATA.test(fim) ? fim : null,
    p_saldo_final: saldoFinal !== null && Number.isFinite(saldoFinal) ? saldoFinal : null,
    p_linhas: linhas.map((l) => ({ data: l.data, valor: l.valor, descricao: l.descricao.slice(0, 300), documento: l.documento, chave: l.chave.slice(0, 300) })),
  });
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  const r = data as { linhas: number; novas: number; repetidas: number; casadas: number };
  const partes = [`${r.novas} linha(s) nova(s)`];
  if (r.repetidas) partes.push(`${r.repetidas} já importada(s) antes`);
  partes.push(`${r.casadas} casada(s) automaticamente`);
  return { ok: partes.join(", ") + "." };
}

async function rpc(nome: string, args: Record<string, unknown>, ok: string): Promise<Resultado> {
  await exigirDono();
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc(nome, args);
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  return { ok };
}

export async function conciliarAutomatico(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const conta = texto(form, "conta");
  if (!conta || !UUID.test(conta)) return { erro: "Conta inválida." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("conciliar_automatico", { p_conta: conta });
  if (error) return { erro: erroDoBanco(error) };
  revalidar();
  return { ok: Number(data) ? `${data} linha(s) casada(s).` : "Nada novo para casar." };
}

export async function casarLancamento(_: Resultado, form: FormData): Promise<Resultado> {
  const linha = texto(form, "linha"), lanc = texto(form, "lancamento");
  if (!linha || !UUID.test(linha) || !lanc || !UUID.test(lanc)) return { erro: "Escolha o lançamento." };
  return rpc("conciliar_linha", { p_linha: linha, p_lancamento: lanc }, "Casado.");
}

export async function casarRecebiveis(_: Resultado, form: FormData): Promise<Resultado> {
  const linha = texto(form, "linha");
  const ids = (texto(form, "ids") ?? "").split(",").filter((x) => UUID.test(x));
  if (!linha || !UUID.test(linha) || ids.length === 0) return { erro: "Escolha os recebíveis." };
  return rpc("conciliar_linha_recebiveis", { p_linha: linha, p_recebiveis: ids }, "Repasse casado.");
}

export async function criarDaLinha(_: Resultado, form: FormData): Promise<Resultado> {
  const linha = texto(form, "linha");
  const categoria = texto(form, "categoria");
  if (!linha || !UUID.test(linha)) return { erro: "Linha inválida." };
  if (categoria && !UUID.test(categoria)) return { erro: "Categoria inválida." };
  return rpc("criar_lancamento_da_linha", { p_linha: linha, p_descricao: texto(form, "descricao") ?? "", p_categoria: categoria }, "Lançamento criado e casado.");
}

export async function ignorarLinha(_: Resultado, form: FormData): Promise<Resultado> {
  const linha = texto(form, "linha");
  if (!linha || !UUID.test(linha)) return { erro: "Linha inválida." };
  return rpc("ignorar_linha", { p_linha: linha, p_motivo: texto(form, "motivo") ?? "" }, "Linha deixada de fora.");
}

export async function desfazerLinha(_: Resultado, form: FormData): Promise<Resultado> {
  const linha = texto(form, "linha");
  if (!linha || !UUID.test(linha)) return { erro: "Linha inválida." };
  return rpc("desfazer_conciliacao", { p_linha: linha }, "Voltou para pendente.");
}
