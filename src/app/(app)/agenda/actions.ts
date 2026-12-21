"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, inteiro, marcado, texto } from "@/lib/campos";
import { dataHora } from "@/lib/formato";
import { choquesDeAgenda, type Agendamento } from "@/lib/regras";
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
  if (Number.isNaN(dados.duracao_min) || dados.duracao_min <= 0) return { erro: "Confira a duração." };

  // Choque de horário do mesmo mecânico: avisa e só grava se marcarem "agendar mesmo assim".
  // A oficina decide: às vezes dá para atender duas motos juntas.
  if (dados.mecanico_id && !marcado(form, "permitir_choque")) {
    const ini = Date.parse(dados.inicio);
    const { data: doDia } = await supabase
      .from("agendamentos")
      .select("id, inicio, duracao_min, nome, situacao")
      .eq("mecanico_id", dados.mecanico_id)
      .gte("inicio", new Date(ini - 24 * 3_600_000).toISOString())
      .lt("inicio", new Date(ini + dados.duracao_min * 60_000).toISOString());
    const choques = choquesDeAgenda({ id, inicio: dados.inicio, duracao_min: dados.duracao_min }, (doDia ?? []) as Agendamento[]);
    if (choques.length) {
      const lista = choques.map((c) => `${dataHora(c.inicio)} ${c.nome}`).join("; ");
      return { erro: `Esse mecânico já tem horário nesse período (${lista}). Para marcar assim mesmo, ligue "Agendar mesmo com choque" e salve de novo.` };
    }
  }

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
