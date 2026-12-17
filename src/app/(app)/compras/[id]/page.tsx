import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { BotaoAcao } from "@/components/botao-acao";
import { AreaTexto, Campo, FormAcao } from "@/components/form-acao";
import { FORMAS, hojeISO, LISTA_FORMAS } from "@/lib/dinheiro";
import { dataHora, moeda, numeroCampo } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Compra, ItemCompra } from "@/lib/tipos";
import { adicionarItemCompra, cancelarCompra, receberCompra, removerItemCompra, salvarCompra } from "../actions";
import { SELO_COMPRA } from "@/lib/rotulos";

export const metadata: Metadata = { title: "Compra" };

export default async function PaginaCompra({ params }: PageProps<"/compras/[id]">) {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") redirect("/");
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("compras").select("*").eq("id", id).maybeSingle<Compra>();
  if (!c) notFound();
  const [{ data: itens }, { data: produtos }, { data: fornecedores }] = await Promise.all([
    supabase.from("itens_compra").select("*").eq("compra_id", id).order("criado_em"),
    supabase.from("produtos").select("id, descricao, custo, estoque_atual, estoque_minimo").eq("ativo", true).order("descricao").limit(2000),
    supabase.from("fornecedores").select("id, nome").order("nome"),
  ]);
  const nomeProduto = Object.fromEntries((produtos ?? []).map((p) => [p.id, p.descricao]));
  const lista = (itens ?? []) as ItemCompra[];
  const aberta = c.situacao === "aberta";
  const baixos = (produtos ?? []).filter((p) => Number(p.estoque_minimo) > 0 && Number(p.estoque_atual) <= Number(p.estoque_minimo));

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/compras" className="inline-flex items-center gap-1 text-sm text-apagado hover:text-papel"><ArrowLeft size={16} aria-hidden /> Compras</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="titulo-pagina">Compra #{c.numero}</h1>
        <span className={`rounded px-2 py-0.5 text-sm ${SELO_COMPRA[c.situacao]}`}>{c.situacao}</span>
        {c.recebida_em && <span className="text-sm text-apagado">recebida em {dataHora(c.recebida_em)}</span>}
      </div>

      <FormAcao acao={salvarCompra} className="cartao mt-6 grid gap-3 p-4 sm:grid-cols-4">
        <input type="hidden" name="id" value={c.id} />
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="fornecedor_id">Fornecedor</label>
          <select id="fornecedor_id" name="fornecedor_id" className="campo" defaultValue={c.fornecedor_id ?? ""} disabled={!aberta}>
            <option value="">—</option>
            {(fornecedores ?? []).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
        </div>
        <Campo rotulo="Nº da nota" name="numero_nota" defaultValue={c.numero_nota ?? ""} />
        <Campo rotulo="Data" name="data" type="date" defaultValue={c.data} />
        <Campo rotulo="Frete (R$)" name="frete" inputMode="decimal" defaultValue={numeroCampo(c.frete)} disabled={!aberta} />
        <AreaTexto rotulo="Observações" name="observacoes" defaultValue={c.observacoes ?? ""} className="sm:col-span-3" />
      </FormAcao>

      <div className="mt-6 overflow-x-auto rounded-lg border border-borda bg-painel">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="border-b border-borda text-left text-xs uppercase text-apagado">
            <tr><th className="px-3 py-2">Peça</th><th className="px-3 py-2 text-right">Qtd.</th><th className="px-3 py-2 text-right">Custo un.</th><th className="px-3 py-2 text-right">Total</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {lista.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-apagado">Sem itens ainda.</td></tr>}
            {lista.map((i) => (
              <tr key={i.id}>
                <td className="px-3 py-2 text-papel">{nomeProduto[i.produto_id] ?? "Peça"}</td>
                <td className="px-3 py-2 text-right font-mono">{numeroCampo(i.quantidade)}</td>
                <td className="px-3 py-2 text-right font-mono">{moeda(i.custo_unitario)}</td>
                <td className="px-3 py-2 text-right font-mono">{moeda(i.quantidade * i.custo_unitario)}</td>
                <td className="px-3 py-2 text-right">
                  {aberta && (
                    <BotaoAcao acao={removerItemCompra} campos={{ id: i.id, compra_id: c.id }} titulo="Remover" className="rounded p-1 text-apagado hover:text-ferrugem">
                      <Trash2 size={16} aria-hidden />
                    </BotaoAcao>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-borda font-mono">
            {Number(c.frete) > 0 && <tr><td colSpan={3} className="px-3 py-1 text-right text-apagado">Frete</td><td className="px-3 py-1 text-right">{moeda(c.frete)}</td><td /></tr>}
            <tr><td colSpan={3} className="px-3 py-2 text-right font-sans font-semibold">Total</td><td className="px-3 py-2 text-right font-bold text-amarelo">{moeda(c.total)}</td><td /></tr>
          </tfoot>
        </table>
      </div>

      {aberta && (
        <>
          <FormAcao acao={adicionarItemCompra} className="cartao mt-3 grid gap-3 p-4 sm:grid-cols-4" botao="Adicionar" limpar>
            <input type="hidden" name="compra_id" value={c.id} />
            <div className="sm:col-span-2">
              <label className="rotulo" htmlFor="produto_id">Peça</label>
              <select id="produto_id" name="produto_id" className="campo" defaultValue="">
                <option value="">Escolha...</option>
                {baixos.length > 0 && (
                  <optgroup label="Abaixo do mínimo">
                    {baixos.map((p) => <option key={`b-${p.id}`} value={p.id}>{p.descricao} (saldo {numeroCampo(p.estoque_atual) || 0})</option>)}
                  </optgroup>
                )}
                <optgroup label="Todas">
                  {(produtos ?? []).map((p) => <option key={p.id} value={p.id}>{p.descricao}{u.perfil === "dono" ? ` (último custo ${moeda(p.custo)})` : ""}</option>)}
                </optgroup>
              </select>
              <Link href="/catalogo?tipo=pecas&novo=1" className="mt-1 inline-block text-xs text-amarelo">+ cadastrar peça nova</Link>
            </div>
            <Campo rotulo="Quantidade" name="quantidade" inputMode="decimal" defaultValue="1" />
            <Campo rotulo="Custo unitário (R$)" name="custo_unitario" inputMode="decimal" required />
          </FormAcao>

          <section className="mt-8">
            <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Receber as peças</h2>
            <FormAcao acao={receberCompra} className="cartao grid gap-3 p-4 sm:grid-cols-4" botao="Receber compra" enviando="Recebendo...">
              <input type="hidden" name="id" value={c.id} />
              <Campo rotulo="1º vencimento" name="vencimento" type="date" defaultValue={hojeISO()} />
              <Campo rotulo="Parcelas" name="parcelas" inputMode="numeric" defaultValue="1" />
              <div>
                <label className="rotulo" htmlFor="forma">Forma</label>
                <select id="forma" name="forma" className="campo" defaultValue="boleto">
                  {LISTA_FORMAS.map((f) => <option key={f} value={f}>{FORMAS[f]}</option>)}
                </select>
              </div>
              <label className="flex items-center gap-2 self-end pb-3 text-sm text-papel">
                <input type="checkbox" name="pago" className="size-4 accent-amarelo" /> Já paguei (à vista)
              </label>
            </FormAcao>
            <div className="mt-3">
              <BotaoAcao acao={cancelarCompra} campos={{ id: c.id }} className="botao-secundario text-ferrugem">Cancelar compra</BotaoAcao>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
