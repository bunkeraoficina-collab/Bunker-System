import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Usuario } from "@/lib/tipos";

/** Usuário logado e ativo, com perfil. Manda para /login se não houver. */
export const usuarioAtual = cache(async (): Promise<Usuario> => {
  const supabase = await criarClienteServidor();
  const { data: claims } = await supabase.auth.getClaims();
  const id = claims?.claims?.sub;
  if (!id) redirect("/login");

  const { data: usuario } = await supabase
    .from("usuarios")
    .select("id, nome, email, perfil, comissao_percentual, ativo, criado_em")
    .eq("id", id)
    .single<Usuario>();

  if (!usuario || !usuario.ativo) {
    // Verificação em duas etapas ligada (talvez em outro aparelho) e código não digitado:
    // o banco esconde o perfil até o código. Manda para a tela do código, sem sair.
    if (claims.claims.aal !== "aal2") {
      const { data } = await supabase.auth.getUser();
      if (data.user?.factors?.some((f) => f.status === "verified")) redirect("/login/codigo");
    }
    await supabase.auth.signOut();
    redirect("/login?motivo=inativo");
  }

  return usuario;
});

/** Para telas e ações só do dono. */
export async function exigirDono(): Promise<Usuario> {
  const usuario = await usuarioAtual();
  if (usuario.perfil !== "dono") redirect("/?aviso=sem-permissao");
  return usuario;
}
