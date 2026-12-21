"use server";

import { revalidatePath } from "next/cache";
import { erroDoBanco, numero, texto } from "@/lib/campos";
import { data, moeda } from "@/lib/formato";
import { exigirDono, usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/tipos";

const link = (v: string | null) => (v && /^https:\/\//.test(v) ? v : null);

/** Registra uma nota emitida fora do sistema. */
export async function registrarNota(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") return { erro: "Só dono e atendente registram notas." };
  const tipo = texto(form, "tipo");
  if (tipo !== "nfse" && tipo !== "nfe" && tipo !== "nfce") return { erro: "Escolha o tipo da nota." };
  const valor = numero(form, "valor");
  if (valor === null || Number.isNaN(valor) || valor < 0) return { erro: "Informe o valor." };
  if (texto(form, "link_pdf") && !link(texto(form, "link_pdf"))) return { erro: "O link do PDF precisa começar com https://" };
  const osId = texto(form, "os_id");
  const supabase = await criarClienteServidor();
  let clienteId = texto(form, "cliente_id");
  if (osId && !clienteId) {
    const { data } = await supabase.from("ordens_servico").select("cliente_id").eq("id", osId).single();
    clienteId = data?.cliente_id ?? null;
  }
  const { error } = await supabase.from("notas_fiscais").insert({
    tipo,
    os_id: osId,
    venda_id: texto(form, "venda_id"),
    cliente_id: clienteId,
    numero: texto(form, "numero"),
    serie: texto(form, "serie"),
    chave: texto(form, "chave")?.replace(/\D/g, "") || null,
    valor,
    emitida_em: texto(form, "emitida_em") ?? undefined,
    link_pdf: link(texto(form, "link_pdf")),
    provedor: "manual",
  });
  if (error?.code === "23505") {
    // A mesma nota já está registrada (mesma chave, ou mesmo tipo + série + número): mostra a que existe.
    const chave = texto(form, "chave")?.replace(/\D/g, "") || null;
    const numeroNota = texto(form, "numero");
    let busca = supabase.from("notas_fiscais").select("numero, serie, emitida_em, valor").neq("situacao", "cancelada").limit(1);
    busca = chave && error.message.includes("chave") ? busca.eq("chave", chave) : busca.eq("tipo", tipo).eq("numero", numeroNota ?? "");
    const { data: existente } = await busca.maybeSingle();
    return {
      erro: existente
        ? `Essa nota já está registrada: nº ${existente.numero ?? "—"}${existente.serie ? ` série ${existente.serie}` : ""}, emitida em ${data(existente.emitida_em)}, ${moeda(existente.valor)}. Nada foi gravado.`
        : erroDoBanco(error),
    };
  }
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/fiscal");
  if (osId) revalidatePath(`/os/${osId}`);
  return { ok: "Nota registrada." };
}

export async function cancelarNota(_: Resultado, form: FormData): Promise<Resultado> {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") return { erro: "Só dono e atendente." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("notas_fiscais").update({ situacao: "cancelada" }).eq("id", texto(form, "id")!);
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/fiscal");
  return {};
}

export async function salvarConfigFiscal(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();
  const aliquota = numero(form, "aliquota_iss");
  const valor = {
    provedor: "manual",
    ambiente: texto(form, "ambiente") === "producao" ? "producao" : "homologacao",
    cnpj: texto(form, "cnpj"),
    razao_social: texto(form, "razao_social"),
    inscricao_municipal: texto(form, "inscricao_municipal"),
    inscricao_estadual: texto(form, "inscricao_estadual"),
    regime: texto(form, "regime"),
    municipio: texto(form, "municipio"),
    codigo_servico: texto(form, "codigo_servico"),
    aliquota_iss: aliquota !== null && !Number.isNaN(aliquota) ? aliquota : null,
  };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("configuracoes").update({ valor }).eq("chave", "fiscal");
  if (error) return { erro: erroDoBanco(error) };
  revalidatePath("/fiscal");
  return { ok: "Dados fiscais salvos." };
}
