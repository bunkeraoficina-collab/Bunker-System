import { Casca } from "@/components/casca";
import { itensVisiveis } from "@/lib/menu";
import { usuarioAtual } from "@/lib/sessao";
import { NOMES_PERFIL } from "@/lib/tipos";

export default async function LayoutApp({ children }: LayoutProps<"/">) {
  const usuario = await usuarioAtual();

  return (
    <Casca
      menu={itensVisiveis(usuario.perfil)}
      nome={usuario.nome}
      perfil={NOMES_PERFIL[usuario.perfil]}
    >
      {children}
    </Casca>
  );
}
