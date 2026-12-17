"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, inteiro, texto } from "@/lib/campos";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado, SituacaoAgendamento } from "@/lib/tipos";

const SITUACOES: SituacaoAgendamento[] = ["marcado", "confirmado", "chegou", "faltou", "cancelado"];

export async function salvarAgendamento(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const id = texto(form, "id");
  const dia = texto(form, "dia");
  const hora = texto(form, "hora");
  if (!dia || !/^\d{4}-\d{2}-\d{2}$/.test(dia) || !hora || !/^\d{2}:\d{2}$/.test(hora)) return { erro: "Informe dia e hora." };

  const supabase = await criarClienteServidor();
  const clienteId = texto(form, "cliente_id");
  let nome = texto(form, "nome");
  let telefone = texto(form, "telefone");
  if (clienteId) {
    const { data } = await supabase.from("clientes").select("nome, telefone").eq("id", clienteId).single();
    nome = nome ?? data?.nome ?? null;
    telefone = telefone ?? data?.telefone ?? null;
  }
  if (!nome) return { erro: "Escolha o cliente ou escreva o nome." };

  const dados = {
    inicio: `${dia}T${hora}:00-03:00`, // horário de Brasília
    duracao_min: inteiro(form, "duracao_min") ?? 60,
    cliente_id: clienteId,
    moto_id: texto(form, "moto_id"),
    nome,
    telefone,
    moto_texto: texto(form, "moto_texto"),
    servico: texto(form, "servico"),
    mecanico_id: texto(form, "mecanico_id"),
    observacoes: texto(form, "observacoes"),
  };
  const { error } = id ? await supabase.from("agendamentos").update(dados).eq("id", id) : await supabase.from("agendamentos").insert(dados);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/agenda");
  revalidatePath("/");
  return { ok: id ? "Salvo." : "Agendado." };
}

export async function mudarAgendamento(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const situacao = texto(form, "situacao") as SituacaoAgendamento;
  if (!SITUACOES.includes(situacao)) return { erro: "Situação inválida." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("agendamentos").update({ situacao }).eq("id", texto(form, "id")!);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/agenda");
  revalidatePath("/");
  return {};
}

export async function apagarAgendamento(_: Resultado, form: FormData): Promise<Resultado> {
  await usuarioAtual();
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("agendamentos").delete().eq("id", texto(form, "id")!);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/agenda");
  return {};
}
