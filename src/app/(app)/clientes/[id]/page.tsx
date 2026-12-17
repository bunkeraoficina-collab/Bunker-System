import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { FormAcao } from "@/components/form-acao";
import { FormCliente } from "@/components/form-cliente";
import { FormMoto } from "@/components/form-moto";
import { SeloSituacao } from "@/components/selo-situacao";
import { data, moeda, placa } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Cliente, Moto, OrdemServico } from "@/lib/tipos";
import { apagarCliente, apagarMoto } from "../actions";

export const metadata: Metadata = { title: "Cliente" };

export default async function PaginaCliente({ params }: PageProps<"/clientes/[id]">) {
  const usuario = await usuarioAtual();
  const { id } = await params;
  const supabase = await criarClienteServidor();

  const [{ data: cliente }, { data: motos }, { data: ordens }] = await Promise.all([
    supabase.from("clientes").select("*").eq("id", id).maybeSingle<Cliente>(),
    supabase.from("motos").select("*").eq("cliente_id", id).order("criado_em"),
    supabase
      .from("ordens_servico")
      .select("id, numero, situacao, moto_id, aberta_em, total_liquido")
      .eq("cliente_id", id)
      .order("aberta_em", { ascending: false })
      .limit(50),
  ]);
  if (!cliente) notFound();
  const listaMotos = (motos ?? []) as Moto[];
  const listaOS = (ordens ?? []) as OrdemServico[];
  const placaDe = Object.fromEntries(listaMotos.map((m) => [m.id, m.placa]));
  const dono = usuario.perfil === "dono";

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/clientes" className="inline-flex items-center gap-1 text-sm text-apagado hover:text-papel">
        <ArrowLeft size={16} aria-hidden /> Clientes
      </Link>
      <h1 className="titulo-pagina mt-2">{cliente.nome}</h1>

      <section className="mt-6">
        <FormCliente cliente={cliente} />
      </section>

      <section className="mt-10">
        <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">
          Motos ({listaMotos.length})
        </h2>
        <div className="space-y-3">
          {listaMotos.map((m) => (
            <details key={m.id} className="cartao group">
              <summary className="flex cursor-pointer flex-wrap items-center gap-3 p-4">
                <span className="rounded bg-amarelo px-2 py-0.5 font-mono font-bold text-fundo">{placa(m.placa)}</span>
                <span className="text-papel">{[m.marca, m.modelo, m.ano].filter(Boolean).join(" ")}</span>
                {m.km_atual != null && <span className="font-mono text-xs text-apagado">{m.km_atual.toLocaleString("pt-BR")} km</span>}
                <Link href={`/motos/${m.id}`} className="botao-secundario ml-auto">Histórico</Link>
                <Link
                  href={`/os/nova?cliente=${cliente.id}&moto=${m.id}`}
                  className="botao-secundario"
                >
                  <Plus size={16} aria-hidden /> Abrir OS
                </Link>
              </summary>
              <div className="border-t border-borda p-4">
                <FormMoto clienteId={cliente.id} moto={m} />
                {dono && (
                  <FormAcao acao={apagarMoto} botao="Apagar moto" enviando="Apagando..." botaoClasse="botao-secundario mt-3 text-ferrugem" className="mt-2">
                    <input type="hidden" name="id" value={m.id} />
                    <input type="hidden" name="cliente_id" value={cliente.id} />
                  </FormAcao>
                )}
              </div>
            </details>
          ))}

          <details className="cartao" open={listaMotos.length === 0}>
            <summary className="cursor-pointer p-4 font-medium text-amarelo">+ Cadastrar moto</summary>
            <div className="border-t border-borda p-4">
              <FormMoto clienteId={cliente.id} />
            </div>
          </details>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">
          Ordens de serviço ({listaOS.length})
        </h2>
        {listaOS.length === 0 ? (
          <p className="cartao p-4 text-apagado">Nenhuma OS ainda.</p>
        ) : (
          <ul className="divide-y divide-borda overflow-hidden rounded-lg border border-borda bg-painel">
            {listaOS.map((o) => (
              <li key={o.id}>
                <Link href={`/os/${o.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-parede">
                  <span className="font-mono text-amarelo">#{o.numero}</span>
                  <SeloSituacao situacao={o.situacao} />
                  <span className="font-mono text-sm text-papel">{placa(placaDe[o.moto_id])}</span>
                  <span className="text-sm text-apagado">{data(o.aberta_em)}</span>
                  <span className="ml-auto font-mono text-papel">{moeda(o.total_liquido)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {dono && (
        <section className="mt-10 border-t border-borda pt-6">
          <FormAcao acao={apagarCliente} botao="Apagar cliente" enviando="Apagando..." botaoClasse="botao-secundario text-ferrugem">
            <input type="hidden" name="id" value={cliente.id} />
            <p className="mb-2 w-full text-sm text-apagado">Só dá para apagar cliente sem motos e sem OS.</p>
          </FormAcao>
        </section>
      )}
    </div>
  );
}
