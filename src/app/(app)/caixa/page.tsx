import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormAcao, Campo } from "@/components/form-acao";
import { caixaAberto } from "@/lib/caixa";
import { FORMAS, LISTA_FORMAS } from "@/lib/dinheiro";
import { dataHora, moeda } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Caixa, Categoria, Lancamento } from "@/lib/tipos";
import { abrirCaixa, fecharCaixa, movimentarCaixa } from "./actions";

export const metadata: Metadata = { title: "Caixa" };

/** Soma entradas e saídas em dinheiro de um caixa: o que deveria estar na gaveta. */
function dinheiroEsperado(caixa: Caixa, movs: Lancamento[]) {
  return movs
    .filter((m) => m.forma === "dinheiro")
    .reduce((s, m) => s + (m.tipo === "entrada" ? Number(m.valor) : -Number(m.valor)), Number(caixa.saldo_inicial));
}

export default async function PaginaCaixa() {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") redirect("/");
  const supabase = await criarClienteServidor();
  const caixa = await caixaAberto();

  if (!caixa) {
    const { data: anteriores } = await supabase
      .from("caixas")
      .select("*")
      .not("fechado_em", "is", null)
      .order("aberto_em", { ascending: false })
      .limit(10);
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="titulo-pagina">Caixa</h1>
        <p className="mt-1 text-apagado">O caixa está fechado. Abra para começar o dia.</p>
        <FormAcao acao={abrirCaixa} className="cartao mt-6 grid gap-4 p-5 sm:grid-cols-2" botao="Abrir caixa" enviando="Abrindo...">
          <Campo rotulo="Troco na gaveta (R$)" name="saldo_inicial" inputMode="decimal" defaultValue="0,00" />
        </FormAcao>

        <h2 className="mt-10 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Últimos caixas</h2>
        <div className="overflow-x-auto rounded-lg border border-borda bg-painel">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="border-b border-borda text-left text-xs uppercase tracking-wide text-apagado">
              <tr>
                <th className="px-3 py-2">Aberto</th>
                <th className="px-3 py-2">Fechado</th>
                <th className="px-3 py-2 text-right">Troco</th>
                <th className="px-3 py-2 text-right">Contado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {(anteriores ?? []).length === 0 && (
                <tr><td colSpan={4} className="px-3 py-4 text-apagado">Nenhum caixa fechado ainda.</td></tr>
              )}
              {(anteriores as Caixa[] | null)?.map((c) => (
                <tr key={c.id}>
                  <td className="px-3 py-2">{dataHora(c.aberto_em)}</td>
                  <td className="px-3 py-2">{c.fechado_em ? dataHora(c.fechado_em) : ""}</td>
                  <td className="px-3 py-2 text-right font-mono">{moeda(c.saldo_inicial)}</td>
                  <td className="px-3 py-2 text-right font-mono">{c.saldo_contado === null ? "" : moeda(c.saldo_contado)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const [{ data: movs }, { data: categorias }] = await Promise.all([
    supabase.from("lancamentos").select("*").eq("caixa_id", caixa.id).order("criado_em", { ascending: false }),
    supabase.from("categorias").select("*").eq("ativo", true).order("nome"),
  ]);
  const lista = (movs ?? []) as Lancamento[];
  const cats = (categorias ?? []) as Categoria[];
  const nomeCat = Object.fromEntries(cats.map((c) => [c.id, c.nome]));
  const esperado = dinheiroEsperado(caixa, lista);
  const porForma = LISTA_FORMAS.map((f) => ({
    forma: f,
    total: lista.filter((m) => m.forma === f && m.tipo === "entrada").reduce((s, m) => s + Number(m.valor), 0),
  })).filter((x) => x.total > 0);
  const totalEntradas = lista.filter((m) => m.tipo === "entrada").reduce((s, m) => s + Number(m.valor), 0);
  const totalSaidas = lista.filter((m) => m.tipo === "saida").reduce((s, m) => s + Number(m.valor), 0);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="titulo-pagina">Caixa</h1>
        <span className="rounded bg-verde/20 px-2 py-0.5 text-sm text-verde">Aberto desde {dataHora(caixa.aberto_em)}</span>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="cartao p-4">
          <p className="rotulo">Troco inicial</p>
          <p className="font-mono text-xl text-papel">{moeda(caixa.saldo_inicial)}</p>
        </div>
        <div className="cartao p-4">
          <p className="rotulo">Entradas</p>
          <p className="font-mono text-xl text-verde">{moeda(totalEntradas)}</p>
        </div>
        <div className="cartao p-4">
          <p className="rotulo">Saídas</p>
          <p className="font-mono text-xl text-ferrugem">{moeda(totalSaidas)}</p>
        </div>
        <div className="cartao p-4">
          <p className="rotulo">Dinheiro na gaveta</p>
          <p className="font-mono text-xl text-amarelo">{moeda(esperado)}</p>
        </div>
      </div>

      {porForma.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          {porForma.map((x) => (
            <span key={x.forma} className="rounded bg-parede px-2 py-1">
              {FORMAS[x.forma]}: <span className="font-mono text-papel">{moeda(x.total)}</span>
            </span>
          ))}
        </div>
      )}

      <section className="mt-8">
        <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Movimentos de hoje</h2>
        <div className="overflow-x-auto rounded-lg border border-borda bg-painel">
          <table className="w-full min-w-[600px] text-sm">
            <thead className="border-b border-borda text-left text-xs uppercase tracking-wide text-apagado">
              <tr>
                <th className="px-3 py-2">Hora</th>
                <th className="px-3 py-2">Descrição</th>
                <th className="px-3 py-2">Categoria</th>
                <th className="px-3 py-2">Forma</th>
                <th className="px-3 py-2 text-right">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {lista.length === 0 && (
                <tr><td colSpan={5} className="px-3 py-4 text-apagado">Nada lançado neste caixa ainda.</td></tr>
              )}
              {lista.map((m) => (
                <tr key={m.id}>
                  <td className="px-3 py-2 font-mono text-apagado">{dataHora(m.criado_em).split(" ").pop()}</td>
                  <td className="px-3 py-2 text-papel">
                    {m.os_id ? <Link href={`/os/${m.os_id}`} className="hover:text-amarelo">{m.descricao}</Link> : m.descricao}
                  </td>
                  <td className="px-3 py-2 text-apagado">{m.categoria_id ? nomeCat[m.categoria_id] : ""}</td>
                  <td className="px-3 py-2">{m.forma ? FORMAS[m.forma] : ""}</td>
                  <td className={`px-3 py-2 text-right font-mono ${m.tipo === "entrada" ? "text-verde" : "text-ferrugem"}`}>
                    {m.tipo === "saida" ? "-" : ""}{moeda(m.valor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Entrada ou saída de dinheiro</h2>
          <p className="mb-3 text-sm text-apagado">Troco que entrou, sangria, ou uma despesa paga com o dinheiro da gaveta. Recebimento de OS é feito na própria OS.</p>
          <FormAcao acao={movimentarCaixa} className="cartao grid gap-3 p-4 sm:grid-cols-2" botao="Lançar" enviando="Lançando..." limpar>
            <div>
              <label className="rotulo" htmlFor="tipo">Tipo</label>
              <select id="tipo" name="tipo" className="campo" defaultValue="saida">
                <option value="saida">Saída</option>
                <option value="entrada">Entrada</option>
              </select>
            </div>
            <Campo rotulo="Valor (R$)" name="valor" inputMode="decimal" required />
            <Campo rotulo="Descrição" name="descricao" required className="sm:col-span-2" />
            <div className="sm:col-span-2">
              <label className="rotulo" htmlFor="categoria_id">Categoria</label>
              <select id="categoria_id" name="categoria_id" className="campo" defaultValue="">
                <option value="">—</option>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>{c.tipo === "entrada" ? "↑" : "↓"} {c.nome}</option>
                ))}
              </select>
            </div>
          </FormAcao>
        </section>

        <section>
          <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Fechar o caixa</h2>
          <p className="mb-3 text-sm text-apagado">
            Conte o dinheiro da gaveta. O sistema espera <span className="font-mono text-amarelo">{moeda(esperado)}</span>; a diferença fica registrada.
          </p>
          <FormAcao acao={fecharCaixa} className="cartao grid gap-3 p-4" botao="Fechar caixa" enviando="Fechando...">
            <input type="hidden" name="id" value={caixa.id} />
            <Campo rotulo="Dinheiro contado (R$)" name="saldo_contado" inputMode="decimal" required />
            <Campo rotulo="Observações" name="observacoes" />
          </FormAcao>
        </section>
      </div>
    </div>
  );
}
