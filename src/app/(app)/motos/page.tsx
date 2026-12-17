import type { Metadata } from "next";
import Link from "next/link";
import { Busca, termoBusca } from "@/components/busca";
import { placa } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Motos" };

type Linha = {
  id: string;
  placa: string;
  marca: string | null;
  modelo: string;
  ano: number | null;
  km_atual: number | null;
  cliente_id: string;
  clientes: { nome: string } | null;
};

export default async function PaginaMotos({ searchParams }: PageProps<"/motos">) {
  await usuarioAtual();
  const { q } = await searchParams;
  const termo = termoBusca(q);

  const supabase = await criarClienteServidor();
  let consulta = supabase
    .from("motos")
    .select("id, placa, marca, modelo, ano, km_atual, cliente_id, clientes(nome)")
    .order("placa")
    .limit(200);
  if (termo) {
    const placaLimpa = termo.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const filtros = [`modelo.ilike.%${termo}%`, `marca.ilike.%${termo}%`];
    if (placaLimpa) filtros.push(`placa.ilike.%${placaLimpa}%`);
    consulta = consulta.or(filtros.join(","));
  }
  const { data } = await consulta;
  const motos = (data ?? []) as unknown as Linha[];

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="titulo-pagina">Motos</h1>
      <p className="mt-1 text-apagado">Para cadastrar uma moto, abra o cliente dono dela.</p>

      <div className="mt-6 flex gap-3">
        <Busca valor={termo} placeholder="Buscar por placa, marca ou modelo" />
      </div>

      {motos.length === 0 ? (
        <p className="cartao mt-4 p-6 text-apagado">{termo ? "Nenhuma moto encontrada." : "Nenhuma moto cadastrada ainda."}</p>
      ) : (
        <ul className="mt-4 divide-y divide-borda overflow-hidden rounded-lg border border-borda bg-painel">
          {motos.map((m) => (
            <li key={m.id}>
              <Link href={`/clientes/${m.cliente_id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-parede">
                <span className="rounded bg-amarelo px-2 py-0.5 font-mono font-bold text-fundo">{placa(m.placa)}</span>
                <span className="text-papel">{[m.marca, m.modelo, m.ano].filter(Boolean).join(" ")}</span>
                {m.km_atual != null && <span className="font-mono text-xs text-apagado">{m.km_atual.toLocaleString("pt-BR")} km</span>}
                <span className="ml-auto text-sm text-apagado">{m.clientes?.nome}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
