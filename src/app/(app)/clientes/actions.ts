"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { erroDoBanco, inteiro, marcado, texto } from "@/lib/campos";
import { conferirDocumento, soDigitos } from "@/lib/documento";
import { normalizarNascimento } from "@/lib/cpf/consulta";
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
    como_conheceu: texto(form, "como_conheceu"),
    indicado_por: texto(form, "indicado_por"),
  };
}

export async function salvarCliente(_: Resultado, form: FormData): Promise<Resultado> {
  const usuario = await usuarioAtual();
  const id = texto(form, "id");
  const dados: Record<string, string | null> & ReturnType<typeof dadosCliente> = dadosCliente(form);
  if (!dados.nome) return { erro: "O nome é obrigatório." };

  const supabase = await criarClienteServidor();

  // CPF/CNPJ: confere os dígitos, grava no formato padrão e não deixa repetir.
  if (dados.cpf_cnpj) {
    const doc = conferirDocumento(dados.cpf_cnpj);
    if (!doc.ok) return { erro: doc.erro };
    dados.cpf_cnpj = doc.formatado;
    const { data: iguais } = await supabase
      .from("clientes")
      .select("id, nome, cpf_cnpj")
      .or(`cpf_cnpj.eq.${doc.formatado},cpf_cnpj.eq.${doc.digitos}`)
      .limit(5);
    const outro = (iguais ?? []).find((c) => c.id !== id && soDigitos(c.cpf_cnpj ?? "") === doc.digitos);
    if (outro) return { erro: `Esse ${doc.digitos.length === 11 ? "CPF" : "CNPJ"} já está no cadastro de ${outro.nome}.` };
  }

  // Data de nascimento e registro de quando o cliente foi avisado da consulta de CPF.
  const nascBruto = texto(form, "data_nascimento");
  if (nascBruto) {
    const nasc = normalizarNascimento(nascBruto);
    if (!nasc) return { erro: "Data de nascimento inválida." };
    dados.data_nascimento = nasc;
  }
  if (marcado(form, "cpf_aviso")) {
    dados.cpf_aviso_em = new Date().toISOString();
    dados.cpf_aviso_por = usuario.id;
    if (texto(form, "cpf_consultado") === "1") {
      dados.cpf_consultado_em = new Date().toISOString();
      dados.cpf_situacao = texto(form, "cpf_situacao");
    }
  }

  // Só mexe na preferência de avisos quando o formulário trouxe a caixinha.
  const preferencias = texto(form, "tem_aviso_whatsapp") ? { aceita_avisos_whatsapp: marcado(form, "aceita_avisos_whatsapp") } : {};

  if (id) {
    const { error } = await supabase.from("clientes").update({ ...dados, ...preferencias }).eq("id", id);
    if (error) return { erro: erroDoBanco(error) };
    revalidatePath(`/clientes/${id}`);
    return { ok: "Salvo." };
  }

  const { data, error } = await supabase.from("clientes").insert({ ...dados, ...preferencias }).select("id").single();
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

/** Inativa (ou reativa) o cliente: some das listas, mas o histórico de OS e motos fica. */
export async function alternarClienteAtivo(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id");
  if (!id) return { erro: "Cliente não informado." };
  const ativo = texto(form, "ativo") === "1";
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("clientes").update({ ativo }).eq("id", id);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath(`/clientes/${id}`);
  revalidatePath("/clientes");
  return { ok: ativo ? "Cliente reativado." : "Cliente inativado." };
}

/** Passa a moto para outro dono (achado pelo CPF/CNPJ). As OS antigas continuam ligadas à moto. */
export async function trocarDonoMoto(_: Resultado, form: FormData): Promise<Resultado> {
  const usuario = await usuarioAtual();
  if (usuario.perfil === "mecanico") return { erro: "Só dono e atendente trocam o dono da moto." };
  const motoId = texto(form, "moto_id");
  const clienteAntigo = texto(form, "cliente_id");
  const bruto = texto(form, "documento");
  if (!motoId || !bruto) return { erro: "Informe o CPF ou CNPJ do novo dono." };
  const doc = conferirDocumento(bruto);
  if (!doc.ok) return { erro: doc.erro };
  const supabase = await criarClienteServidor();
  const { data: achados } = await supabase
    .from("clientes")
    .select("id, nome, cpf_cnpj")
    .or(`cpf_cnpj.eq.${doc.formatado},cpf_cnpj.eq.${doc.digitos}`)
    .limit(5);
  const novo = (achados ?? []).find((c) => soDigitos(c.cpf_cnpj ?? "") === doc.digitos);
  if (!novo) return { erro: "Não achei cliente com esse documento. Cadastre o novo dono primeiro." };
  if (novo.id === clienteAntigo) return { erro: "Esse já é o dono da moto." };
  const { error } = await supabase.from("motos").update({ cliente_id: novo.id }).eq("id", motoId);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath(`/clientes/${clienteAntigo}`);
  revalidatePath(`/clientes/${novo.id}`);
  revalidatePath("/motos");
  return { ok: `Moto passou para ${novo.nome}.` };
}
