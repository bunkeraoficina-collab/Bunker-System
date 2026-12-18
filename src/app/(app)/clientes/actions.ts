"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { erroDoBanco, inteiro, texto } from "@/lib/campos";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

function dadosCliente(form: FormData) {
  return {
    nome: texto(form, "nome"),
    cpf_cnpj: texto(form, "cpf_cnpj"),
    telefone: texto(form, "telefone"),
    email: texto(form, "email"),
    endereco: texto(form, "endereco"),
    observacoes: texto(form, "observacoes"),
  };
}

export async function salvarCliente(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id");
  const dados = dadosCliente(form);
  if (!dados.nome) return { erro: "O nome é obrigatório." };

  const supabase = await criarClienteServidor();
  if (id) {
    const { error } = await supabase.from("clientes").update(dados).eq("id", id);
    if (error) return { erro: erroDoBanco(error) };
    revalidatePath(`/clientes/${id}`);
    return { ok: "Salvo." };
  }

  const { data, error } = await supabase.from("clientes").insert(dados).select("id").single();
  if (error) return { erro: erroDoBanco(error) };
  const pedido = texto(form, "voltar_para");
  // Só caminhos do próprio sistema (nada de https://... ou //site).
  const destino = pedido && /^\/(?![\/\\])/.test(pedido) ? pedido : null;
  redirect(destino ? `${destino}${destino.includes("?") ? "&" : "?"}cliente=${data.id}` : `/clientes/${data.id}`);
}

export async function apagarCliente(_: Resultado, form: FormData): Promise<Resultado> {
  const usuario = await usuarioAtual();
  if (usuario.perfil !== "dono") return { erro: "Só o dono pode apagar clientes." };
  const id = texto(form, "id");
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("clientes").delete().eq("id", id!);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/clientes");
  redirect("/clientes");
}

function dadosMoto(form: FormData) {
  return {
    placa: texto(form, "placa"),
    marca: texto(form, "marca"),
    modelo: texto(form, "modelo"),
    ano: inteiro(form, "ano"),
    cor: texto(form, "cor"),
    cilindrada: inteiro(form, "cilindrada"),
    chassi: texto(form, "chassi"),
    km_atual: inteiro(form, "km_atual"),
    observacoes: texto(form, "observacoes"),
  };
}

export async function salvarMoto(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id");
  const clienteId = texto(form, "cliente_id");
  const dados = dadosMoto(form);
  if (!dados.placa || !dados.modelo) return { erro: "Placa e modelo são obrigatórios." };
  if ([dados.ano, dados.cilindrada, dados.km_atual].some((n) => Number.isNaN(n))) {
    return { erro: "Ano, cilindrada e km precisam ser números." };
  }

  const supabase = await criarClienteServidor();
  const { error } = id
    ? await supabase.from("motos").update(dados).eq("id", id)
    : await supabase.from("motos").insert({ ...dados, cliente_id: clienteId });
  if (error) return { erro: erroDoBanco(error) };

  revalidatePath(`/clientes/${clienteId}`);
  revalidatePath("/motos");
  revalidatePath("/os/nova");
  return { ok: id ? "Moto salva." : "Moto cadastrada." };
}

export async function apagarMoto(_: Resultado, form: FormData): Promise<Resultado> {
  const usuario = await usuarioAtual();
  if (usuario.perfil !== "dono") return { erro: "Só o dono pode apagar motos." };
  const id = texto(form, "id");
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("motos").delete().eq("id", id!);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath(`/clientes/${texto(form, "cliente_id")}`);
  return { ok: "Moto apagada." };
}
