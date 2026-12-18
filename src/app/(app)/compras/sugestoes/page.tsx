import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { numeroCampo } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Lista de compras sugerida" };

type Item = { produto_id: string; descricao: string; codigo: string | null; saldo: number; minimo: number; daOS: number };

/** Peças abaixo do mínimo e peças que as OS abertas precisam e não têm no estoque. */
export default async function SugestoesDeCompra() {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") redirect("/");
  const supabase = await criarClienteServidor();
  const [{ data: produtos }, { data: itens }] = await Promise.all([
    supabase.from("produtos").select("id, descricao, codigo, estoque_atual, estoque_minimo").eq("ativo", true).limit(5000),
    supabase
      .from("itens_os")
      .select("produto_id, quantidade, ordens_servico!inner(situacao)")
      .eq("tipo", "peca")
      .eq("situacao", "aprovado")
      .not("produto_id", "is", null)
      .in("ordens_servico.situacao", ["aprovada", "em_execucao", "aguardando_peca"])
      .limit(5000),
  ]);

  const precisaDaOS = new Map<string, number>();
  for (const i of (itens ?? []) as { produto_id: string; quantidade: number }[]) {
    precisaDaOS.set(i.produto_id, (precisaDaOS.get(i.produto_id) ?? 0) + Number(i.quantidade));
  }
  const lista: Item[] = [];
  for (const p of produtos ?? []) {
    const saldo = Number(p.estoque_atual);
    const minimo = Number(p.estoque_minimo);
    const daOS = precisaDaOS.get(p.id) ?? 0;
    if ((minimo > 0 && saldo <= minimo) || daOS > saldo) {
      lista.push({ produto_id: p.id, descricao: p.descricao, codigo: p.codigo, saldo, minimo, daOS });
    }
  }
  const falta = (i: Item) => Math.max(i.minimo - i.saldo, 0) + Math.max(i.daOS - Math.max(i.saldo, 0), 0);
  lista.sort((a, b) => falta(b) - falta(a));

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/compras" className="text-sm text-apagado hover:text-papel">← Compras</Link>
      <h1 className="titulo-pagina mt-2">Lista de compras sugerida</h1>
      <p className="mt-1 text-apagado">Peças abaixo do estoque mínimo e peças que as OS aprovadas ou em execução precisam e não têm no saldo.</p>
      <div className="mt-4 overflow-x-auto rounded-lg border border-borda bg-painel">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="border-b border-borda text-left text-xs uppercase tracking-wide text-apagado">
            <tr>
              <th className="px-3 py-2">Peça</th>
              <th className="px-3 py-2 text-right">Saldo</th>
              <th className="px-3 py-2 text-right">Mínimo</th>
              <th className="px-3 py-2 text-right">Pedidas nas OS</th>
              <th className="px-3 py-2 text-right">Sugestão</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {lista.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-apagado">Nada para comprar agora.</td></tr>}
            {lista.map((i) => (
              <tr key={i.produto_id}>
                <td className="px-3 py-2 text-papel">{i.descricao} {i.codigo && <span className="font-mono text-xs text-apagado">{i.codigo}</span>}</td>
                <td className="px-3 py-2 text-right font-mono">{numeroCampo(i.saldo) || 0}</td>
                <td className="px-3 py-2 text-right font-mono text-apagado">{numeroCampo(i.minimo) || 0}</td>
                <td className="px-3 py-2 text-right font-mono text-apagado">{numeroCampo(i.daOS) || 0}</td>
                <td className="px-3 py-2 text-right font-mono text-amarelo">{numeroCampo(falta(i)) || 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-apagado">Para comprar, abra uma <Link href="/compras" className="text-amarelo">nova compra</Link> com o fornecedor e lance as peças.</p>
    </div>
  );
}
