import Link from "next/link";
import { itensVisiveis } from "@/lib/menu";
import { usuarioAtual } from "@/lib/sessao";

const FASES: Record<number, string> = {
  1: "Fase 1 · OS e quadro da oficina",
  2: "Fase 2 · Financeiro e dashboard",
};

export default async function Inicio({ searchParams }: PageProps<"/">) {
  const usuario = await usuarioAtual();
  const { aviso } = await searchParams;
  const primeiroNome = usuario.nome.split(" ")[0];

  const proximos = itensVisiveis(usuario.perfil)
    .flatMap((g) => g.itens)
    .filter((i) => i.fase > 0);
  const fases = [...new Set(proximos.map((i) => i.fase))].sort();

  return (
    <div className="mx-auto max-w-5xl">
      {aviso === "sem-permissao" && (
        <p className="mb-6 rounded-md border border-ferrugem/60 bg-ferrugem/15 px-4 py-3 text-sm text-papel">
          Essa tela é só para o perfil dono.
        </p>
      )}

      <p className="font-mono text-xs uppercase tracking-[0.3em] text-amarelo">Bem-vindo</p>
      <h1 className="titulo-pagina mt-1">Fala, {primeiroNome}</h1>
      <p className="mt-2 max-w-2xl text-apagado">
        Esta é a base do sistema da Bunker. O login, os perfis e o histórico de alterações já
        funcionam; as telas da oficina chegam nas próximas fases.
      </p>

      {fases.map((fase) => (
        <section key={fase} className="mt-10">
          <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">
            {FASES[fase] ?? `Fase ${fase}`}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {proximos
              .filter((i) => i.fase === fase)
              .map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="cartao block h-full p-4 transition hover:border-amarelo"
                  >
                    <p className="font-semibold text-papel">{item.rotulo}</p>
                    <p className="mt-1 text-sm text-apagado">{item.descricao}</p>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
