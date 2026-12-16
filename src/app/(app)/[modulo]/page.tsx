import { notFound, redirect } from "next/navigation";
import { Construction } from "lucide-react";
import { itemPorHref } from "@/lib/menu";
import { usuarioAtual } from "@/lib/sessao";

// Telas que ainda vão ser construídas: mostram em que fase chegam.
export default async function ModuloEmBreve({ params }: PageProps<"/[modulo]">) {
  const { modulo } = await params;
  const item = itemPorHref(`/${modulo}`);
  if (!item || item.fase === 0) notFound();

  const usuario = await usuarioAtual();
  if (item.perfis && !item.perfis.includes(usuario.perfil)) redirect("/?aviso=sem-permissao");

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="titulo-pagina">{item.rotulo}</h1>
      <div className="cartao mt-6 overflow-hidden">
        <div className="fita h-2" aria-hidden />
        <div className="flex gap-4 p-6">
          <Construction className="mt-1 shrink-0 text-amarelo" size={28} aria-hidden />
          <div>
            <p className="font-display text-lg font-bold uppercase tracking-wide text-papel">
              Chega na fase {item.fase}
            </p>
            <p className="mt-1 text-apagado">{item.descricao}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
