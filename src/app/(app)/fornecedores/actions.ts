"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, marcado, texto } from "@/lib/campos";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

export async function salvarFornecedor(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id");
  const dados = {
    nome: texto(form, "nome"),
    cnpj: texto(form, "cnpj"),
    telefone: texto(form, "telefone"),
    email: texto(form, "email"),
    contato: texto(form, "contato"),
    observacoes: texto(form, "observacoes"),
    ativo: id ? marcado(form, "ativo") : true,
  };
  if (!dados.nome) return { erro: "O nome é obrigatório." };
  const supabase = await criarClienteServidor();
  const { error } = id ? await supabase.from("fornecedores").update(dados).eq("id", id) : await supabase.from("fornecedores").insert(dados);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/fornecedores");
  revalidatePath("/compras");
  return { ok: id ? "Salvo." : "Fornecedor cadastrado." };
}
