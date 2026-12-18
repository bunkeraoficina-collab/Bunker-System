import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Campo, FormAcao } from "@/components/form-acao";
import { hojeISO } from "@/lib/dinheiro";
import { data, moeda } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Compra } from "@/lib/tipos";
import { SELO_COMPRA } from "@/lib/rotulos";
import { criarCompra } from "./actions";

export const metadata: Metadata = { title: "Compras" };


export default async function PaginaCompras() {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") redirect("/");
  const supabase = await criarClienteServidor();
  const [{ data: compras }, { data: fornecedores }] = await Promise.all([
    supabase.from("compras").select("*, fornecedores(nome)").order("criado_em", { ascending: false }).limit(200),
    supabase.from("fornecedores").select("id, nome").eq("ativo", true).order("nome"),
  ]);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3"><h1 className="titulo-pagina">Compras</h1><Link href="/compras/sugestoes" className="botao-secundario">Lista de compras sugerida</Link></div>
      <p className="mt-1 text-apagado">Monte o pedido, e quando as peças chegarem clique em receber: entra no estoque, atualiza o custo e vira conta a pagar.</p>

      <FormAcao acao={criarCompra} className="cartao mt-6 grid gap-3 p-4 sm:grid-cols-4" botao="Nova compra" enviando="Criando...">
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="fornecedor_id">Fornecedor</label>
          <select id="fornecedor_id" name="fornecedor_id" className="campo" defaultValue="">
            <option value="">—</option>
            {(fornecedores ?? []).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
          <Link href="/fornecedores" className="mt-1 inline-block text-xs text-amarelo">+ cadastrar fornecedor</Link>
        </div>
        <Campo rotulo="Nº da nota" name="numero_nota" />
        <Campo rotulo="Data" name="data" type="date" defaultValue={hojeISO()} />
      </FormAcao>

      <ul className="mt-6 space-y-2">
        {((compras ?? []) as (Compra & { fornecedores: { nome: string } | null })[]).map((c) => (
          <li key={c.id}>
            <Link href={`/compras/${c.id}`} className="cartao flex flex-wrap items-center gap-3 p-4 hover:border-aco">
              <span className="font-mono text-amarelo">#{c.numero}</span>
              <span className="text-papel">{c.fornecedores?.nome ?? "Sem fornecedor"}</span>
              {c.numero_nota && <span className="text-sm text-apagado">NF {c.numero_nota}</span>}
              <span className="text-sm text-apagado">{data(c.data)}</span>
              <span className={`rounded px-2 py-0.5 text-xs ${SELO_COMPRA[c.situacao]}`}>{c.situacao}</span>
              <span className="ml-auto font-mono">{moeda(c.total)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
