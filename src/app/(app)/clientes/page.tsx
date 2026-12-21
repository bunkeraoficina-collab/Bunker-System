import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Busca, termoBusca } from "@/components/busca";
import { FormCliente } from "@/components/form-cliente";
import { placa } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Clientes" };

type Linha = {
  id: string;
  nome: string;
  telefone: string | null;
  motos: { placa: string; modelo: string }[];
};

export default async function PaginaClientes({ searchParams }: PageProps<"/clientes">) {
  await usuarioAtual();
  const { q, novo, situacao } = await searchParams;
  const inativos = situacao === "inativos";
  const termo = termoBusca(q);

  const supabase = await criarClienteServidor();
  let consulta = supabase
    .from("clientes")
    .select("id, nome, telefone, motos(placa, modelo)")
    .eq("ativo", !inativos)
    .order("nome")
    .limit(200);

  if (termo) {
    // Busca por nome, telefone, CPF ou placa de uma das motos.
    const placaLimpa = termo.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const { data: porPlaca } = placaLimpa
      ? await supabase.from("motos").select("cliente_id").ilike("placa", `%${placaLimpa}%`).limit(50)
      : { data: [] };
    const ids = (porPlaca ?? []).map((m) => m.cliente_id);
    const filtros = [`nome.ilike.%${termo}%`, `telefone.ilike.%${termo}%`, `cpf_cnpj.ilike.%${termo}%`];
    if (ids.length) filtros.push(`id.in.(${ids.join(",")})`);
    consulta = consulta.or(filtros.join(","));
  }

  const { data } = await consulta;
  const clientes = (data ?? []) as Linha[];

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="titulo-pagina">Clientes</h1>
        <Link href={novo ? "/clientes" : "/clientes?novo=1"} className="botao">
          <Plus size={18} aria-hidden /> Novo cliente
        </Link>
      </div>

      {novo && (
        <div className="mt-6">
          <FormCliente />
        </div>
      )}

      <div className="mt-6 flex gap-3">
        <Busca valor={termo} placeholder="Buscar por nome, telefone, CPF ou placa" />
        <Link href={inativos ? "/clientes" : "/clientes?situacao=inativos"} className="botao-secundario whitespace-nowrap">
          {inativos ? "Ver ativos" : "Ver inativos"}
        </Link>
      </div>

      {clientes.length === 0 ? (
        <p className="cartao mt-4 p-6 text-apagado">
          {termo ? "Nenhum cliente encontrado." : "Nenhum cliente cadastrado ainda."}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-borda overflow-hidden rounded-lg border border-borda bg-painel">
          {clientes.map((c) => (
            <li key={c.id}>
              <Link href={`/clientes/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-parede">
                <span className="font-medium text-papel">{c.nome}</span>
                {c.telefone && <span className="font-mono text-sm text-apagado">{c.telefone}</span>}
                <span className="ml-auto flex flex-wrap gap-1.5">
                  {c.motos.map((m) => (
                    <span key={m.placa} className="rounded bg-aco px-2 py-0.5 font-mono text-xs text-papel">
                      {placa(m.placa)} · {m.modelo}
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
