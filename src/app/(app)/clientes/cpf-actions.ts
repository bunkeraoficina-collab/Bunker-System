"use server";

import { cpfValido } from "@/lib/documento";
import { consultarCpf, consultaCpfAtiva, idadeEm, type DadosCpf } from "@/lib/cpf/consulta";
import { hojeISO } from "@/lib/dinheiro";
import { dentroDoLimite } from "@/lib/seguranca/limite";
import { usuarioAtual } from "@/lib/sessao";

export type ResultadoCpf =
  | { ok: true; dados: DadosCpf; menor: boolean }
  | { ok: false; mensagem: string };

/** Só roda com o aviso ao cliente marcado. Não grava nada: o que vale é o que for salvo no cadastro. */
export async function consultarDadosDoCpf(cpf: string, nascimento: string, clienteAvisado: boolean): Promise<ResultadoCpf> {
  const usuario = await usuarioAtual();
  if (!clienteAvisado) {
    return { ok: false, mensagem: "Avise o cliente que vamos consultar os dados dele pelo CPF e marque a caixa." };
  }
  if (!cpfValido(cpf ?? "")) return { ok: false, mensagem: "CPF inválido. Confira os números." };
  if (!consultaCpfAtiva()) return { ok: false, mensagem: "A consulta de CPF ainda não foi ligada. Preencha à mão." };

  // Consulta paga: limite por usuário para ninguém gastar créditos em massa.
  if (!(await dentroDoLimite("consulta", usuario.id))) {
    return { ok: false, mensagem: "Muitas consultas seguidas. Espere um pouco ou preencha à mão." };
  }

  const r = await consultarCpf(cpf, nascimento);
  if (!r.ok) return r;
  return { ok: true, dados: r.dados, menor: idadeEm(r.dados.nascimento, hojeISO()) < 18 };
}
