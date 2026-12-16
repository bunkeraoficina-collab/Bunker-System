import type { Metadata } from "next";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Usuario } from "@/lib/tipos";
import { EditarUsuario, NovoUsuario } from "./formularios";

export const metadata: Metadata = { title: "Usuários" };

export default async function PaginaUsuarios() {
  const eu = await exigirDono();
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("usuarios")
    .select("id, nome, email, perfil, comissao_percentual, ativo, criado_em")
    .order("ativo", { ascending: false })
    .order("nome");
  const usuarios = (data ?? []) as Usuario[];

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="titulo-pagina">Usuários</h1>
      <p className="mt-1 text-apagado">
        Quem acessa o sistema e o que pode ver. Dono vê tudo, inclusive o financeiro; atendente
        cuida de OS, clientes e caixa; mecânico vê as OS e o quadro.
      </p>

      <h2 className="mb-3 mt-8 font-display text-xl font-bold uppercase tracking-wide text-papel">
        Novo usuário
      </h2>
      <NovoUsuario />

      <h2 className="mb-3 mt-10 font-display text-xl font-bold uppercase tracking-wide text-papel">
        Equipe ({usuarios.length})
      </h2>
      <div className="space-y-3">
        {usuarios.map((u) => (
          <EditarUsuario key={u.id} usuario={u} souEu={u.id === eu.id} />
        ))}
      </div>
    </div>
  );
}
