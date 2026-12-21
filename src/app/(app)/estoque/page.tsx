import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Campo, FormAcao } from "@/components/form-acao";
import { dataHora, moeda, numeroCampo } from "@/lib/formato";
import { termoBusca } from "@/components/busca";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { MovimentoEstoque, Produto } from "@/lib/tipos";
import { ajustarEstoque } from "./actions";

export const metadata: Metadata = { title: "Estoque" };

const ORIGEM = { os: "OS", compra: "Compra", ajuste: "Ajuste", balcao: "Balcão", devolucao: "Devolução" };

export default async function PaginaEstoque({ searchParams }: PageProps<"/estoque">) {
  const u = await usuarioAtual();
  const sp = await searchParams;
  const filtro = sp.filtro === "baixo" ? "baixo" : "todos";
  const q = termoBusca(sp.q);
  const supabase = await criarClienteServidor();

  let consulta = supabase.from("produtos").select("*").eq("ativo", true).order("descricao").limit(2000);
  if (q) consulta = consulta.or(`descricao.ilike.%${q.replace(/_/g, " ")}%,codigo.ilike.%${q.replace(/_/g, " ")}%`);
  const [{ data: produtos }, { data: movs }] = await Promise.all([
    consulta,
    supabase.from("movimentos_estoque").select("*, produtos(descricao)").order("criado_em", { ascending: false }).limit(40),
  ]);
  const todos = (produtos ?? []) as Produto[];
  const baixos = todos.filter((p) => Number(p.estoque_minimo) > 0 && Number(p.estoque_atual) <= Number(p.estoque_minimo));
  const lista = filtro === "baixo" ? baixos : todos;
  const valorEstoque = todos.reduce((s, p) => s + Math.max(Number(p.estoque_atual), 0) * Number(p.custo), 0);
  const ehDono = u.perfil === "dono";
  const balcao = u.perfil !== "mecanico";

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="titulo-pagina">Estoque</h1>
      <p className="mt-1 text-apagado">Baixa automática: peças saem quando a OS é entregue ou vendidas no balcão, e entram quando a compra é recebida.</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="cartao p-4"><p className="rotulo">Peças ativas</p><p className="font-mono text-xl text-papel">{todos.length}</p></div>
        <Link href="/estoque?filtro=baixo" className={`cartao p-4 hover:border-aco ${baixos.length ? "border-ferrugem/60" : ""}`}>
          <p className="rotulo flex items-center gap-1">{baixos.length > 0 && <AlertTriangle size={14} className="text-ferrugem" aria-hidden />} Abaixo do mínimo</p>
          <p className="font-mono text-xl text-papel">{baixos.length}</p>
        </Link>
        {ehDono && <div className="cartao p-4"><p className="rotulo">Valor em estoque (custo)</p><p className="font-mono text-xl text-amarelo">{moeda(valorEstoque)}</p></div>}
      </div>

      <form method="get" className="mt-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar peça ou código" className="campo max-w-sm" aria-label="Buscar peça" />
        {filtro === "baixo" && <input type="hidden" name="filtro" value="baixo" />}
        <button className="botao" type="submit">Buscar</button>
        <Link href="/compras/sugestoes" className="botao-secundario">Lista de compras sugerida</Link>
        {balcao && <Link href="/estoque/inventario" className="botao-secundario">Inventário</Link>}
        <Link href="/estoque" className={filtro === "todos" ? "botao-secundario border-amarelo" : "botao-secundario"}>Todas</Link>
        <Link href="/estoque?filtro=baixo" className={filtro === "baixo" ? "botao-secundario border-amarelo" : "botao-secundario"}>Comprar (abaixo do mínimo)</Link>
      </form>

      <div className="mt-3 overflow-x-auto rounded-lg border border-borda bg-painel">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-borda text-left text-xs uppercase tracking-wide text-apagado">
            <tr>
              <th className="px-3 py-2">Peça</th>
              <th className="px-3 py-2 text-right">Saldo</th>
              <th className="px-3 py-2 text-right">Mínimo</th>
              {ehDono && <th className="px-3 py-2 text-right">Custo</th>}
              <th className="px-3 py-2 text-right">Venda</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {lista.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-apagado">Nenhuma peça aqui.</td></tr>}
            {lista.map((p) => {
              const baixo = Number(p.estoque_minimo) > 0 && Number(p.estoque_atual) <= Number(p.estoque_minimo);
              return (
                <tr key={p.id}>
                  <td className="px-3 py-2 text-papel">{p.descricao} {p.codigo && <span className="font-mono text-xs text-apagado">{p.codigo}</span>} {p.localizacao && <span className="rounded bg-parede px-1.5 text-xs text-apagado">{p.localizacao}</span>}</td>
                  <td className={`px-3 py-2 text-right font-mono ${baixo ? "text-ferrugem" : Number(p.estoque_atual) < 0 ? "text-ferrugem" : "text-papel"}`}>{numeroCampo(p.estoque_atual) || 0}</td>
                  <td className="px-3 py-2 text-right font-mono text-apagado">{numeroCampo(p.estoque_minimo) || 0}</td>
                  {ehDono && <td className="px-3 py-2 text-right font-mono">{moeda(p.custo)}</td>}
                  <td className="px-3 py-2 text-right font-mono">{moeda(p.preco_venda)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {balcao && (
          <section>
            <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Ajustar</h2>
            <FormAcao acao={ajustarEstoque} className="cartao grid gap-3 p-4 sm:grid-cols-2" botao="Ajustar" limpar>
              <div className="sm:col-span-2">
                <label className="rotulo" htmlFor="produto_id">Peça</label>
                <select id="produto_id" name="produto_id" className="campo" defaultValue="">
                  <option value="">Escolha...</option>
                  {todos.map((p) => <option key={p.id} value={p.id}>{p.descricao} (saldo {numeroCampo(p.estoque_atual) || 0})</option>)}
                </select>
              </div>
              <div>
                <label className="rotulo" htmlFor="modo">Tipo</label>
                <select id="modo" name="modo" className="campo" defaultValue="contagem">
                  <option value="contagem">Contei e tem (saldo final)</option>
                  <option value="entrada">Entrada (+)</option>
                  <option value="saida">Saída / perda (−)</option>
                  <option value="devolucao_cliente">Devolução do cliente (+)</option>
                  <option value="devolucao_fornecedor">Devolução ao fornecedor (−)</option>
                </select>
              </div>
              <Campo rotulo="Quantidade" name="quantidade" inputMode="decimal" required />
              <Campo rotulo="Motivo" name="observacao" className="sm:col-span-2" />
            </FormAcao>
          </section>
        )}
        <section>
          <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Últimos movimentos</h2>
          <ul className="cartao divide-y divide-borda text-sm">
            {(movs ?? []).length === 0 && <li className="p-3 text-apagado">Nada ainda.</li>}
            {((movs ?? []) as (MovimentoEstoque & { produtos: { descricao: string } | null })[]).map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="font-mono text-xs text-apagado">{dataHora(m.criado_em)}</span>
                <span className="rounded bg-parede px-1.5 text-xs">{ORIGEM[m.origem]}</span>
                <span className="text-papel">{m.produtos?.descricao}</span>
                {m.observacao && <span className="text-xs text-apagado">{m.observacao}</span>}
                <span className={`ml-auto font-mono ${Number(m.quantidade) > 0 ? "text-verde" : "text-ferrugem"}`}>
                  {Number(m.quantidade) > 0 ? "+" : ""}{numeroCampo(m.quantidade)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
