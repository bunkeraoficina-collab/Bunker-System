import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Moldura } from "@/components/login/moldura";
import { criarClienteServidor } from "@/lib/supabase/server";
import { DigitarCodigo } from "./digitar";

export const metadata: Metadata = { title: "Código de verificação" };

/** Segunda etapa do login: o código de 6 dígitos do aplicativo autenticador. */
export default async function PaginaCodigo() {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (nivel?.currentLevel === "aal2" || nivel?.nextLevel !== "aal2") redirect("/");

  return (
    <Moldura titulo="Código">
      <DigitarCodigo />
    </Moldura>
  );
}
