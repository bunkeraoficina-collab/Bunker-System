"use server";

import { buscarCep, buscarCepPorEndereco, cepValido, ufValida, type EnderecoCep } from "@/lib/cep";
import { usuarioAtual } from "@/lib/sessao";

export type ResultadoCep = { ok: true; endereco: EnderecoCep } | { ok: false; mensagem: string };
export type ResultadoRua = { ok: true; lista: EnderecoCep[] } | { ok: false; mensagem: string };

export async function consultarCep(cep: string): Promise<ResultadoCep> {
  await usuarioAtual();
  if (!cepValido(cep ?? "")) return { ok: false, mensagem: "O CEP tem 8 números." };
  const r = await buscarCep(cep);
  if (r === "falha") return { ok: false, mensagem: "Não deu para consultar agora. Preencha o endereço à mão." };
  if (!r) return { ok: false, mensagem: "CEP não encontrado. Confira ou procure pelo nome da rua." };
  return { ok: true, endereco: r };
}

export async function procurarCepPorRua(uf: string, cidade: string, rua: string): Promise<ResultadoRua> {
  await usuarioAtual();
  if (!ufValida(uf ?? "")) return { ok: false, mensagem: "Escolha o estado." };
  if ((cidade ?? "").trim().length < 3 || (rua ?? "").trim().length < 3) {
    return { ok: false, mensagem: "Digite a cidade e pelo menos 3 letras do nome da rua." };
  }
  const r = await buscarCepPorEndereco(uf, cidade, rua);
  if (r === "falha") return { ok: false, mensagem: "Não deu para consultar agora. Tente de novo." };
  if (r.length === 0) return { ok: false, mensagem: "Nenhum CEP achado. Tente menos letras da rua." };
  return { ok: true, lista: r };
}
