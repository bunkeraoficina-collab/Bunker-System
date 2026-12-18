"use server";

import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { dentroDoLimite, ipDoPedido } from "@/lib/seguranca/limite";

export type EstadoLogin = { erro?: string };

export async function entrar(_: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const senha = String(form.get("senha") ?? "");

  if (!email || !senha) return { erro: "Preencha e-mail e senha." };
  if (email.length > 254 || senha.length > 200) return { erro: "E-mail ou senha incorretos." };

  // Trava quem tenta adivinhar senha: por IP + e-mail, só por IP e só por e-mail (ataque vindo de vários IPs).
  const ip = await ipDoPedido();
  const liberado = (await dentroDoLimite("login", `${ip}|${email}`)) && (await dentroDoLimite("login", `${ip}|*`)) && (await dentroDoLimite("login", `*|${email}`));
  if (!liberado) return { erro: "Muitas tentativas. Espere alguns minutos e tente de novo." };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });

  if (error) {
    return { erro: "E-mail ou senha incorretos." };
  }
  redirect("/");
}

export async function sair() {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut();
  redirect("/login");
}
