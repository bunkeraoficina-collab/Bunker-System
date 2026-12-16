"use server";

import { revalidatePath } from "next/cache";
import { exigirDono } from "@/lib/sessao";
import { criarClienteAdmin, criarClienteServidor } from "@/lib/supabase/server";
import type { Perfil } from "@/lib/tipos";

export type Resultado = { ok?: string; erro?: string };

const PERFIS: Perfil[] = ["dono", "atendente", "mecanico"];

function lerPerfil(valor: FormDataEntryValue | null): Perfil | null {
  const p = String(valor ?? "") as Perfil;
  return PERFIS.includes(p) ? p : null;
}

export async function criarUsuario(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();

  const nome = String(form.get("nome") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const senha = String(form.get("senha") ?? "");
  const perfil = lerPerfil(form.get("perfil"));

  if (!nome || !email || !perfil) return { erro: "Preencha nome, e-mail e perfil." };
  if (senha.length < 8) return { erro: "A senha precisa ter pelo menos 8 caracteres." };

  const admin = criarClienteAdmin();
  const { error } = await admin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome, perfil },
  });

  if (error) {
    if (error.message.toLowerCase().includes("already")) {
      return { erro: "Já existe um usuário com esse e-mail." };
    }
    return { erro: `Não deu para criar: ${error.message}` };
  }

  revalidatePath("/usuarios");
  return { ok: `${nome} foi cadastrado. Passe o e-mail e a senha para a pessoa.` };
}

export async function atualizarUsuario(_: Resultado, form: FormData): Promise<Resultado> {
  const dono = await exigirDono();

  const id = String(form.get("id") ?? "");
  const nome = String(form.get("nome") ?? "").trim();
  const perfil = lerPerfil(form.get("perfil"));
  const comissao = Number(String(form.get("comissao") ?? "0").replace(",", "."));
  const ativo = form.get("ativo") === "on";

  if (!id || !nome || !perfil) return { erro: "Dados incompletos." };
  if (!Number.isFinite(comissao) || comissao < 0 || comissao > 100) {
    return { erro: "A comissão deve ficar entre 0 e 100%." };
  }
  if (id === dono.id && (!ativo || perfil !== "dono")) {
    return { erro: "Você não pode tirar o seu próprio acesso de dono." };
  }

  // Usa a sessão do dono para o histórico registrar quem alterou.
  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("usuarios")
    .update({ nome, perfil, comissao_percentual: comissao, ativo })
    .eq("id", id);

  if (error) {
    if (error.message.includes("pelo menos um dono")) {
      return { erro: "A oficina precisa ter pelo menos um dono ativo." };
    }
    return { erro: `Não deu para salvar: ${error.message}` };
  }

  // Bloqueia (ou libera) o login de quem foi desativado.
  const admin = criarClienteAdmin();
  await admin.auth.admin.updateUserById(id, { ban_duration: ativo ? "none" : "876000h" });

  revalidatePath("/usuarios");
  return { ok: "Salvo." };
}

export async function trocarSenha(_: Resultado, form: FormData): Promise<Resultado> {
  await exigirDono();

  const id = String(form.get("id") ?? "");
  const senha = String(form.get("senha") ?? "");
  if (senha.length < 8) return { erro: "A senha precisa ter pelo menos 8 caracteres." };

  const admin = criarClienteAdmin();
  const { error } = await admin.auth.admin.updateUserById(id, { password: senha });
  if (error) return { erro: `Não deu para trocar: ${error.message}` };

  return { ok: "Senha trocada." };
}
