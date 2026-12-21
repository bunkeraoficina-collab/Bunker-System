import type { Metadata } from "next";
import Link from "next/link";
import { Check, Download, Pencil, RotateCcw, Trash2, Upload } from "lucide-react";
import { BotaoAcao } from "@/components/botao-acao";
import { Campo, FormAcao } from "@/components/form-acao";
import { FormLancamento } from "@/components/form-lancamento";
import { FORMAS, hojeISO, limitesDoMes } from "@/lib/dinheiro";
import { listasFinanceiro, situacaoLancamento } from "@/lib/financeiro";
import { data, moeda, numeroCampo } from "@/lib/formato";
import { termoBusca } from "@/components/busca";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Lancamento } from "@/lib/tipos";
import { apagarFixo, apagarLancamento, baixarEmLote, baixarLancamento, criarLancamento, desfazerBaixaLote, gerarFixos, salvarFixo } from "./actions";

export const metadata: Metadata = { title: "Contas a pagar e receber" };

const SELO = {
  pago: "bg-verde/20 text-verde",
  aberto: "bg-parede text-texto",
  atrasado: "bg-ferrugem/20 text-ferrugem",
};

const so = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function PaginaLancamentos({ searchParams }: PageProps<"/lancamentos">) {
  await exigirDono();
  const sp = await searchParams;
  const hoje = hojeISO();
  const aba = so(sp.aba) === "fixos" ? "fixos" : "lancamentos";
  const listas = await listasFinanceiro();
  const nomeCat = Object.fromEntries(listas.categorias.map((c) => [c.id, c.nome]));
  const nomeConta = Object.fromEntries(listas.contas.map((c) => [c.id, c.nome]));
  const supabase = await criarClienteServidor();

  const abas = (
    <div className="mt-4 flex flex-wrap gap-2">
      <Link href="/lancamentos" className={aba === "lancamentos" ? "botao" : "botao-secundario"}>Lançamentos</Link>
      <Link href="/lancamentos?aba=fixos" className={aba === "fixos" ? "botao" : "botao-secundario"}>Fixos do mês</Link>
      <Link href="/financeiro/importar" className="botao-secundario ml-auto"><Upload size={16} aria-hidden /> Importar planilha</Link>
    </div>
  );

  if (aba === "fixos") {
    const { data: fixos } = await supabase.from("lancamentos_fixos").select("*").order("dia_vencimento");
    return (
      <div className="mx-auto max-w-6xl">
        <h1 className="titulo-pagina">Contas a pagar e receber</h1>
        {abas}
        <p className="mt-4 text-sm text-apagado">
          Contas que se repetem todo mês (aluguel, internet, salários). Clique em &quot;Gerar&quot; e elas entram como contas a pagar do mês, sem duplicar.
        </p>
        <FormAcao acao={gerarFixos} className="cartao mt-4 flex flex-wrap items-end gap-3 p-4" botao="Gerar contas do mês" enviando="Gerando...">
          <Campo rotulo="Mês" name="mes" type="month" defaultValue={hoje.slice(0, 7)} />
        </FormAcao>

        <div className="mt-6 space-y-3">
          {(fixos ?? []).map((f) => (
            <details key={f.id} className="cartao">
              <summary className="flex cursor-pointer flex-wrap items-center gap-3 p-4">
                <span className={`rounded px-2 py-0.5 text-xs ${f.tipo === "entrada" ? "bg-verde/20 text-verde" : "bg-ferrugem/20 text-ferrugem"}`}>{f.tipo === "entrada" ? "Entrada" : "Saída"}</span>
                <span className={f.ativo ? "text-papel" : "text-apagado line-through"}>{f.descricao}</span>
                <span className="text-sm text-apagado">todo dia {f.dia_vencimento}</span>
                <span className="ml-auto font-mono">{moeda(f.valor)}</span>
              </summary>
              <div className="border-t border-borda p-4">
                <FormAcao acao={salvarFixo} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <input type="hidden" name="id" value={f.id} />
                  <input type="hidden" name="tipo" value={f.tipo} />
                  <Campo rotulo="Descrição" name="descricao" defaultValue={f.descricao} className="lg:col-span-2" />
                  <Campo rotulo="Valor (R$)" name="valor" inputMode="decimal" defaultValue={numeroCampo(f.valor)} />
                  <Campo rotulo="Dia do vencimento" name="dia_vencimento" inputMode="numeric" defaultValue={f.dia_vencimento} />
                  <div>
                    <label className="rotulo" htmlFor={`cat-${f.id}`}>Categoria</label>
                    <select id={`cat-${f.id}`} name="categoria_id" className="campo" defaultValue={f.categoria_id ?? ""}>
                      <option value="">—</option>
                      {listas.categorias.filter((c) => c.tipo === f.tipo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="rotulo" htmlFor={`conta-${f.id}`}>Conta</label>
                    <select id={`conta-${f.id}`} name="conta_id" className="campo" defaultValue={f.conta_id ?? ""}>
                      <option value="">—</option>
                      {listas.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 self-end pb-3 text-sm text-papel">
                    <input type="checkbox" name="ativo" defaultChecked={f.ativo} className="size-4 accent-amarelo" /> Ativo
                  </label>
                </FormAcao>
                <div className="mt-3">
                  <BotaoAcao acao={apagarFixo} campos={{ id: f.id }} className="botao-secundario text-ferrugem">
                    <Trash2 size={14} aria-hidden /> Apagar fixo
                  </BotaoAcao>
                </div>
              </div>
            </details>
          ))}
        </div>

        <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Novo fixo</h2>
        <FormAcao acao={salvarFixo} className="cartao grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" botao="Cadastrar" limpar>
          <div>
            <label className="rotulo" htmlFor="tipo-fixo">Tipo</label>
            <select id="tipo-fixo" name="tipo" className="campo" defaultValue="saida">
              <option value="saida">Saída</option>
              <option value="entrada">Entrada</option>
            </select>
          </div>
          <Campo rotulo="Descrição" name="descricao" required className="lg:col-span-2" />
          <Campo rotulo="Valor (R$)" name="valor" inputMode="decimal" required />
          <Campo rotulo="Dia do vencimento" name="dia_vencimento" inputMode="numeric" required />
          <div>
            <label className="rotulo" htmlFor="cat-novo">Categoria</label>
            <select id="cat-novo" name="categoria_id" className="campo" defaultValue="">
              <option value="">—</option>
              {listas.categorias.map((c) => <option key={c.id} value={c.id}>{c.tipo === "entrada" ? "↑" : "↓"} {c.nome}</option>)}
            </select>
          </div>
          <div>
            <label className="rotulo" htmlFor="conta-novo">Conta</label>
            <select id="conta-novo" name="conta_id" className="campo" defaultValue="">
              <option value="">—</option>
              {listas.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
        </FormAcao>
      </div>
    );
  }

  // Filtros: por padrão, o mês atual pelo vencimento.
  const mes = limitesDoMes(hoje);
  const de = so(sp.de) ?? mes.de;
  const ate = so(sp.ate) ?? mes.ate;
  const tipo = so(sp.tipo);
  const situacao = so(sp.situacao);
  const categoria = so(sp.categoria);
  const q = so(sp.q)?.trim().slice(0, 60);

  let consulta = supabase.from("lancamentos").select("*").order("vencimento").order("criado_em").limit(1000);
  if (situacao !== "atrasado") consulta = consulta.gte("vencimento", de).lte("vencimento", ate);
  if (tipo === "entrada" || tipo === "saida") consulta = consulta.eq("tipo", tipo);
  if (situacao === "pago") consulta = consulta.not("pago_em", "is", null);
  if (situacao === "aberto") consulta = consulta.is("pago_em", null);
  if (situacao === "atrasado") consulta = consulta.is("pago_em", null).lt("vencimento", hoje);
  if (categoria) consulta = consulta.eq("categoria_id", categoria);
  if (q) consulta = consulta.ilike("descricao", `%${termoBusca(q).replace(/_/g, " ")}%`);
  const { data: linhas } = await consulta;
  const lista = (linhas ?? []) as Lancamento[];

  const soma = (f: (l: Lancamento) => boolean) => lista.filter(f).reduce((s, l) => s + Number(l.valor), 0);
  const resumo = {
    recebido: soma((l) => l.tipo === "entrada" && !!l.pago_em),
    pago: soma((l) => l.tipo === "saida" && !!l.pago_em),
    aReceber: soma((l) => l.tipo === "entrada" && !l.pago_em),
    aPagar: soma((l) => l.tipo === "saida" && !l.pago_em),
  };
  // Baixa em lote em dois passos: prévia (quantidade e soma) e confirmação com os mesmos números.
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const loteAte = so(sp.lote_ate)?.match(/^\d{4}-\d{2}-\d{2}$/) ? so(sp.lote_ate) : undefined;
  const loteForn = so(sp.lote_forn) && UUID_RE.test(so(sp.lote_forn)!) ? so(sp.lote_forn) : undefined;
  const [{ data: previa, error: erroPrevia }, { data: lotes }] = await Promise.all([
    loteAte
      ? supabase.rpc("previa_baixa_lote", { p_ate: loteAte, p_fornecedor: loteForn ?? null }).single<{ quantidade: number; total: number }>()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("baixas_lote").select("id, ate, quantidade, total, pago_em, criado_em, desfeito_em").order("criado_em", { ascending: false }).limit(5),
  ]);

  const exportar = new URLSearchParams({ de, ate, ...(tipo ? { tipo } : {}), ...(situacao ? { situacao } : {}) });

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="titulo-pagina">Contas a pagar e receber</h1>
      {abas}

      <form className="cartao mt-4 grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-7" method="get">
        <div><label className="rotulo" htmlFor="de">Vence de</label><input id="de" name="de" type="date" defaultValue={de} className="campo" /></div>
        <div><label className="rotulo" htmlFor="ate">até</label><input id="ate" name="ate" type="date" defaultValue={ate} className="campo" /></div>
        <div>
          <label className="rotulo" htmlFor="f-tipo">Tipo</label>
          <select id="f-tipo" name="tipo" defaultValue={tipo ?? ""} className="campo">
            <option value="">Todos</option><option value="entrada">Entradas</option><option value="saida">Saídas</option>
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="f-sit">Situação</label>
          <select id="f-sit" name="situacao" defaultValue={situacao ?? ""} className="campo">
            <option value="">Todas</option><option value="aberto">Em aberto</option><option value="atrasado">Atrasadas (qualquer data)</option><option value="pago">Pagas</option>
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="f-cat">Categoria</label>
          <select id="f-cat" name="categoria" defaultValue={categoria ?? ""} className="campo">
            <option value="">Todas</option>
            {listas.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
        <div><label className="rotulo" htmlFor="f-q">Busca</label><input id="f-q" name="q" defaultValue={q} className="campo" /></div>
        <div className="flex items-end gap-2"><button className="botao" type="submit">Filtrar</button></div>
      </form>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Recebido", resumo.recebido, "text-verde"],
          ["A receber", resumo.aReceber, "text-papel"],
          ["Pago", resumo.pago, "text-ferrugem"],
          ["A pagar", resumo.aPagar, "text-amarelo"],
        ].map(([r, v, c]) => (
          <div key={r as string} className="cartao p-4">
            <p className="rotulo">{r}</p>
            <p className={`font-mono text-xl ${c}`}>{moeda(v as number)}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex justify-end">
        <a href={`/lancamentos/exportar?${exportar}`} className="botao-secundario"><Download size={16} aria-hidden /> Exportar para Excel</a>
      </div>

      <div className="mt-3 overflow-x-auto rounded-lg border border-borda bg-painel">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="border-b border-borda text-left text-xs uppercase tracking-wide text-apagado">
            <tr>
              <th className="px-3 py-2">Vencimento</th>
              <th className="px-3 py-2">Descrição</th>
              <th className="px-3 py-2">Categoria</th>
              <th className="px-3 py-2">Conta / forma</th>
              <th className="px-3 py-2">Situação</th>
              <th className="px-3 py-2 text-right">Valor</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {lista.length === 0 && <tr><td colSpan={7} className="px-3 py-4 text-apagado">Nada nesse filtro.</td></tr>}
            {lista.map((l) => {
              const sit = situacaoLancamento(l, hoje);
              return (
                <tr key={l.id}>
                  <td className="px-3 py-2 font-mono">{data(l.vencimento)}</td>
                  <td className="px-3 py-2 text-papel">
                    {l.os_id ? <Link href={`/os/${l.os_id}`} className="hover:text-amarelo">{l.descricao}</Link> : l.descricao}
                  </td>
                  <td className="px-3 py-2 text-apagado">{l.categoria_id ? nomeCat[l.categoria_id] : ""}</td>
                  <td className="px-3 py-2 text-apagado">{[l.conta_id && nomeConta[l.conta_id], l.forma && FORMAS[l.forma]].filter(Boolean).join(" · ")}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded px-2 py-0.5 text-xs ${SELO[sit]}`}>{sit === "pago" ? `pago ${data(l.pago_em)}` : sit}</span>
                  </td>
                  <td className={`px-3 py-2 text-right font-mono ${l.tipo === "entrada" ? "text-verde" : "text-ferrugem"}`}>
                    {l.tipo === "saida" ? "-" : ""}{moeda(l.valor)}
                  </td>
                  <td className="px-3 py-2">
                    <span className="flex justify-end gap-1">
                      <BotaoAcao
                        acao={baixarLancamento}
                        campos={{ id: l.id, acao: l.pago_em ? "reabrir" : "pagar" }}
                        titulo={l.pago_em ? "Reabrir" : "Dar baixa (pago hoje)"}
                        className="rounded p-1 text-apagado hover:text-verde"
                      >
                        {l.pago_em ? <RotateCcw size={16} aria-hidden /> : <Check size={16} aria-hidden />}
                      </BotaoAcao>
                      <Link href={`/lancamentos/${l.id}`} title="Editar" aria-label="Editar" className="rounded p-1 text-apagado hover:text-papel"><Pencil size={16} /></Link>
                      <BotaoAcao acao={apagarLancamento} campos={{ id: l.id }} titulo="Apagar" className="rounded p-1 text-apagado hover:text-ferrugem">
                        <Trash2 size={16} aria-hidden />
                      </BotaoAcao>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {lista.length >= 1000 && (
        <p className="mt-2 text-sm text-ferrugem" role="alert">Mostrando só os primeiros 1.000 lançamentos, e os totais acima contam só esses. Diminua o período ou use os filtros; o painel financeiro tem os totais completos.</p>
      )}

      <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Novo lançamento</h2>
      <div className="cartao p-4">
        <FormLancamento acao={criarLancamento} {...listas} hoje={hoje} />
        <details className="cartao mt-3" open={Boolean(loteAte) || undefined}>
          <summary className="cursor-pointer p-4 font-medium text-amarelo">Pagar várias contas de uma vez</summary>
          <form method="get" className="flex flex-wrap items-end gap-3 border-t border-borda p-4">
            <div>
              <label className="rotulo" htmlFor="lote_ate">Contas a pagar vencendo até</label>
              <input id="lote_ate" name="lote_ate" type="date" className="campo" defaultValue={loteAte ?? hoje} required />
            </div>
            <div>
              <label className="rotulo" htmlFor="lote_forn">Só deste fornecedor</label>
              <select id="lote_forn" name="lote_forn" className="campo" defaultValue={loteForn ?? ""}>
                <option value="">Todos</option>
                {listas.fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </select>
            </div>
            <button type="submit" className="botao-secundario">Ver quantas são</button>
          </form>
          {loteAte && (
            <div className="border-t border-borda p-4">
              {erroPrevia ? (
                <p className="text-sm text-ferrugem" role="alert">Não deu para contar as contas agora. Tente de novo.</p>
              ) : !previa || Number(previa.quantidade) === 0 ? (
                <p className="text-sm text-apagado">Nenhuma conta a pagar em aberto vencendo até {data(loteAte)}{loteForn ? " desse fornecedor" : ""}.</p>
              ) : (
                <FormAcao acao={baixarEmLote} botao={`Pagar ${previa.quantidade} conta(s)`} enviando="Baixando..." botaoClasse="botao" className="grid gap-3">
                  <input type="hidden" name="ate" value={loteAte} />
                  <input type="hidden" name="fornecedor_id" value={loteForn ?? ""} />
                  <input type="hidden" name="quantidade" value={String(previa.quantidade)} />
                  <input type="hidden" name="total" value={Number(previa.total).toFixed(2)} />
                  <p className="text-sm text-papel">
                    Vão ser marcadas como pagas hoje <strong>{previa.quantidade} conta(s)</strong>, somando <strong className="font-mono">{moeda(previa.total)}</strong>
                    {" "}(todas as saídas em aberto que vencem até {data(loteAte)}{loteForn ? ", só desse fornecedor" : ", de todos os fornecedores"}). Inclui contas que não aparecem na lista acima.
                  </p>
                  <p className="text-xs text-apagado">Se a lista mudar antes de confirmar, o sistema recusa e pede para conferir de novo. Dá para desfazer o lote inteiro depois.</p>
                </FormAcao>
              )}
            </div>
          )}
          {(lotes ?? []).length > 0 && (
            <div className="border-t border-borda p-4">
              <p className="rotulo">Últimas baixas em lote</p>
              <ul className="mt-2 divide-y divide-borda text-sm">
                {(lotes ?? []).map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center gap-3 py-2">
                    <span className="text-apagado">{data(b.pago_em)}</span>
                    <span className="text-papel">{b.quantidade} conta(s) até {data(b.ate)}</span>
                    <span className="font-mono">{moeda(b.total)}</span>
                    <span className="ml-auto">
                      {b.desfeito_em ? (
                        <span className="text-xs text-apagado">desfeito</span>
                      ) : (
                        <BotaoAcao acao={desfazerBaixaLote} campos={{ id: b.id }} className="text-xs text-apagado hover:text-ferrugem">desfazer lote</BotaoAcao>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </details>
      </div>
    </div>
  );
}
