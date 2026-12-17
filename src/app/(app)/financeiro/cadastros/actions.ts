"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, marcado, numero, texto } from "@/lib/campos";
import { LISTA_FORMAS } from "@/lib/dinheiro";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

function revalidar() {
  revalidatePath("/financeiro", "layout");
  revalidatePath("/lancamentos");
  revalidatePath("/caixa");
}

export async function salvarConta(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const id = texto(form, "id");
  const tipo = texto(form, "tipo") ?? "banco";
  const dados = {
    nome: texto(form, "nome"),
    tipo: ["caixa", "banco", "maquininha", "outro"].includes(tipo) ? tipo : "outro",
    saldo_inicial: numero(form, "saldo_inicial") ?? 0,
    formas: form.getAll("formas").map(String).filter((f) => (LISTA_FORMAS as string[]).includes(f)),
    ativo: id ? marcado(form, "ativo") : true,
  };
  if (!dados.nome) return { erro: "Dê um nome para a conta." };
  if (Number.isNaN(dados.saldo_inicial)) return { erro: "Saldo inicial inválido." };
  const supabase = await criarClienteServidor();
  const { error } = id ? await supabase.from("contas").update(dados).eq("id", id) : await supabase.from("contas").insert(dados);
  if (error) return { erro: error.code === "23505" ? "Já existe uma conta com esse nome." : erroDoBanco(error) };
  revalidar();
  return { ok: "Salvo." };
}

export async function salvarCategoria(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const id = texto(form, "id");
  const dados: Record<string, unknown> = { nome: texto(form, "nome"), ativo: id ? marcado(form, "ativo") : true };
  if (!id) dados.tipo = texto(form, "tipo") === "entrada" ? "entrada" : "saida";
  if (!dados.nome) return { erro: "Dê um nome para a categoria." };
  const supabase = await criarClienteServidor();
  const { error } = id ? await supabase.from("categorias").update(dados).eq("id", id) : await supabase.from("categorias").insert(dados);
  if (error) return { erro: error.code === "23505" ? "Já existe uma categoria com esse nome." : erroDoBanco(error) };
  revalidar();
  return { ok: "Salvo." };
}
