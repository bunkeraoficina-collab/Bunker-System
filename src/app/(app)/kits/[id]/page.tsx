import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { BotaoAcao } from "@/components/botao-acao";
import { AreaTexto, Campo, FormAcao } from "@/components/form-acao";
import { moeda, numeroCampo } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Kit } from "@/lib/tipos";
import { adicionarItemKit, removerItemKit, salvarKit } from "../actions";

export const metadata: Metadata = { title: "Kit de revisão" };

type ItemComNomes = { id: string; tipo: string; quantidade: number; produtos: { descricao: string; preco_venda: number } | null; servicos: { descricao: string; preco: number } | null };

export default async function PaginaKit({ params }: PageProps<"/kits/[id]">) {
  const u = await usuarioAtual();
  const pode = u.perfil !== "mecanico";
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: k } = await supabase.from("kits").select("*").eq("id", id).maybeSingle<Kit>();
  if (!k) notFound();
  const [{ data: itens }, { data: pecas }, { data: servicos }] = await Promise.all([
    supabase.from("itens_kit").select("id, tipo, quantidade, produtos(descricao, preco_venda), servicos(descricao, preco)").eq("kit_id", id).order("criado_em"),
    supabase.from("produtos").select("id, descricao").eq("ativo", true).order("descricao").limit(2000),
    supabase.from("servicos").select("id, descricao").eq("ativo", true).order("descricao").limit(500),
  ]);
  const lista = (itens ?? []) as unknown as ItemComNomes[];
  const total = lista.reduce((s, i) => s + Number(i.quantidade) * Number(i.produtos?.preco_venda ?? i.servicos?.preco ?? 0), 0);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/kits" className="inline-flex items-center gap-1 text-sm text-apagado hover:text-papel"><ArrowLeft size={16} aria-hidden /> Kits de revisão</Link>
      <h1 className="titulo-pagina mt-2">{k.nome}</h1>

      <ul className="cartao mt-6 divide-y divide-borda text-sm">
        {lista.length === 0 && <li className="p-4 text-apagado">Adicione as peças e serviços do kit abaixo.</li>}
        {lista.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
            <span className="rounded bg-aco px-1.5 font-mono text-[10px] uppercase text-apagado">{i.tipo === "peca" ? "peça" : "serviço"}</span>
            <span className="text-papel">{i.produtos?.descricao ?? i.servicos?.descricao}</span>
            <span className="font-mono text-apagado">{numeroCampo(i.quantidade)}x</span>
            <span className="ml-auto font-mono">{moeda(Number(i.quantidade) * Number(i.produtos?.preco_venda ?? i.servicos?.preco ?? 0))}</span>
            {pode && (
              <BotaoAcao acao={removerItemKit} campos={{ id: i.id, kit_id: k.id }} titulo="Remover" className="rounded p-1 text-apagado hover:text-ferrugem"><Trash2 size={16} aria-hidden /></BotaoAcao>
            )}
          </li>
        ))}
        <li className="flex justify-between px-4 py-2 font-mono"><span className="font-sans text-apagado">Total com preços de hoje</span><span className="text-amarelo">{moeda(total)}</span></li>
      </ul>

      {pode && (
        <>
          <FormAcao acao={adicionarItemKit} className="cartao mt-3 grid gap-3 p-4 sm:grid-cols-3" botao="Adicionar" limpar>
            <input type="hidden" name="kit_id" value={k.id} />
            <div className="sm:col-span-2">
              <label className="rotulo" htmlFor="item">Peça ou serviço</label>
              <select id="item" name="item" className="campo" defaultValue="">
                <option value="">Escolha...</option>
                <optgroup label="Serviços">{(servicos ?? []).map((s) => <option key={s.id} value={`s:${s.id}`}>{s.descricao}</option>)}</optgroup>
                <optgroup label="Peças">{(pecas ?? []).map((p) => <option key={p.id} value={`p:${p.id}`}>{p.descricao}</option>)}</optgroup>
              </select>
            </div>
            <Campo rotulo="Quantidade" name="quantidade" inputMode="decimal" defaultValue="1" />
          </FormAcao>

          <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Dados do kit</h2>
          <FormAcao acao={salvarKit} className="cartao grid gap-3 p-4 sm:grid-cols-2">
            <input type="hidden" name="id" value={k.id} />
            <Campo rotulo="Nome" name="nome" defaultValue={k.nome} required />
            <Campo rotulo="Modelos" name="modelos" defaultValue={k.modelos ?? ""} />
            <AreaTexto rotulo="Observações" name="observacoes" defaultValue={k.observacoes ?? ""} />
            <label className="flex items-center gap-2 self-end pb-3 text-sm text-papel">
              <input type="checkbox" name="ativo" defaultChecked={k.ativo} className="size-4 accent-amarelo" /> Ativo
            </label>
          </FormAcao>
        </>
      )}
    </div>
  );
}
