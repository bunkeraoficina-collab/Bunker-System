import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Moldura } from "@/components/login/moldura";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { GerenciarDuasEtapas } from "./gerenciar";

export const metadata: Metadata = { title: "Verificação em duas etapas" };

/** Ligar a verificação (obrigatória para o dono) e cuidar dos aparelhos cadastrados. */
export default async function PaginaDuasEtapas() {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (nivel?.currentLevel === "aal1" && nivel.nextLevel === "aal2") redirect("/login/codigo");
  const usuario = await usuarioAtual();

  return (
    <Moldura titulo="Duas etapas" largura="max-w-lg">
      <GerenciarDuasEtapas obrigatoria={usuario.perfil === "dono"} />
    </Moldura>
  );
}
