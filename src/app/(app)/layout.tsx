import { redirect } from "next/navigation";
import { Casca } from "@/components/casca";
import { alertaCopias, type RegistroCopia } from "@/lib/copias/regras";
import { itensVisiveis } from "@/lib/menu";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { NOMES_PERFIL } from "@/lib/tipos";

/** Para o dono: alerta se a cópia de segurança falhou ou está atrasada. */
async function alertaDoDono(): Promise<string | null> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("copias_seguranca")
    .select("criada_em, tipo, ok, erro")
    .order("criada_em", { ascending: false })
    .limit(20);
  if (error) return null; // tabela ainda não criada no banco: sem alerta
  return alertaCopias((data ?? []) as RegistroCopia[], new Date());
}

export default async function LayoutApp({ children }: LayoutProps<"/">) {
  const usuario = await usuarioAtual();
  // Dono: verificação em duas etapas obrigatória. Sem ela ligada, vai direto para ligar.
  if (usuario.perfil === "dono") {
    const { data: nivel } = await (await criarClienteServidor()).auth.mfa.getAuthenticatorAssuranceLevel();
    if (nivel?.nextLevel !== "aal2") redirect("/login/duas-etapas");
  }
  const alerta = usuario.perfil === "dono" ? await alertaDoDono() : null;

  return (
    <Casca
      menu={itensVisiveis(usuario.perfil)}
      nome={usuario.nome}
      perfil={NOMES_PERFIL[usuario.perfil]}
      alerta={alerta}
    >
      {children}
    </Casca>
  );
}
