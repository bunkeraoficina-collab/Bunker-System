import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { BotaoAcao } from "@/components/botao-acao";
import { Campo, FormAcao } from "@/components/form-acao";
import { sugerirLancamentos, sugerirRecebiveis, type LancamentoCandidato, type RecebivelCandidato } from "@/lib/conciliacao";
import { FORMAS, hojeISO, limitesDoMes } from "@/lib/dinheiro";
import { data, moeda } from "@/lib/formato";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Categoria, Conta, FormaPagamento } from "@/lib/tipos";
import { casarLancamento, casarRecebiveis, conciliarAutomatico, criarDaLinha, desfazerLinha, ignorarLinha } from "./actions";
import { ImportarExtrato } from "./importar-extrato";

export const metadata: Metadata = { title: "Conciliação bancária" };

type Linha = {
  id: string; data: string; valor: number; descricao: string; documento: string | null; situacao: "pendente" | "conciliada" | "ignorada";
  como: string | null; lancamento_id: string | null; observacao: string | null; lancamentos: { descricao: string } | null;
};
type Fechamento = {
  cobertura: { de: string | null; ate: string | null };
  linhas: { total: number; conciliadas: number; ignoradas: number; pendentes: number; pendentes_entrada: number; pendentes_saida: number };
  sem_extrato: { quantidade: number; entradas: number; saidas: number };
  recebiveis_atrasados: { quantidade: number; valor: number };
  saldo: { data: string; banco: number; sistema: number; diferenca: number } | null;
};

const so = (v: string | string[] | undefined) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const COMO: Record<string, string> = { automatico: "casada sozinha", manual: "casada à mão", criado: "lançamento criado", recebiveis: "repasse do cartão" };

/** Conciliação: extrato do banco x lançamentos do sistema, com as divergências antes de fechar o mês. Só o dono. */
export default async function PaginaConciliacao({ searchParams }: PageProps<"/financeiro/conciliacao">) {
  await exigirDono();
  const sp = await searchParams;
  const mes = limitesDoMes(hojeISO());
  const de = so(sp.de) ?? mes.de;
  const ate = so(sp.ate) ?? mes.ate;
  const supabase = await criarClienteServidor();

  const { data: contasDados } = await supabase.from("contas").select("*").eq("ativo", true).order("nome");
  const contas = ((contasDados ?? []) as Conta[]).filter((c) => c.tipo !== "caixa");
  const conta = contas.find((c) => c.id === sp.conta) ?? contas.find((c) => c.tipo === "banco") ?? contas[0];
  if (!conta) {
    return <div className="mx-auto max-w-6xl"><h1 className="titulo-pagina">Conciliação bancária</h1><p className="mt-2 text-apagado">Cadastre uma conta de banco em <Link className="underline" href="/financeiro/cadastros">Cadastros do financeiro</Link>.</p></div>;
  }

  const [{ data: fech, error: erroFech }, { data: linhasDados }, { data: lancDados }, { data: casadosDados }, { data: recDados }, { data: cats }, { data: maqs }, { data: extratos }] = await Promise.all([
    supabase.rpc("fechamento_conciliacao", { p_conta: conta.id, p_de: de, p_ate: ate }),
    supabase.from("extrato_linhas").select("*, lancamentos(descricao)").eq("conta_id", conta.id).gte("data", de).lte("data", ate).order("data").order("valor").limit(3000),
    supabase.from("lancamentos").select("id, tipo, descricao, valor, taxa_cartao, pago_em, vencimento, forma")
      .eq("conta_id", conta.id).or(`pago_em.gte.${somarDias(de, -15)},and(pago_em.is.null,vencimento.gte.${somarDias(de, -15)})`)
      .lte("vencimento", somarDias(ate, 15)).limit(5000),
    supabase.from("extrato_linhas").select("lancamento_id").eq("conta_id", conta.id).not("lancamento_id", "is", null).gte("data", somarDias(de, -60)).limit(10000),
    supabase.from("recebiveis_cartao").select("id, maquina_id, previsto_para, valor_liquido").eq("situacao", "previsto").is("extrato_linha_id", null)
      .gte("previsto_para", somarDias(de, -7)).lte("previsto_para", somarDias(ate, 7)).limit(5000),
    supabase.from("categorias").select("*").eq("ativo", true).order("nome"),
    supabase.from("maquinas_cartao").select("id, nome, operadora"),
    supabase.from("extratos").select("id, arquivo, inicio, fim, novas, linhas, criado_em").eq("conta_id", conta.id).order("criado_em", { ascending: false }).limit(5),
  ]);
  const f = fech as Fechamento | null;
  const linhas = (linhasDados ?? []) as Linha[];
  const pendentes = linhas.filter((l) => l.situacao === "pendente");
  const resolvidas = linhas.filter((l) => l.situacao !== "pendente");
  const lancs = (lancDados ?? []) as LancamentoCandidato[];
  const casados = new Set((casadosDados ?? []).map((x) => x.lancamento_id as string));
  const recs = (recDados ?? []) as RecebivelCandidato[];
  const categorias = (cats ?? []) as Categoria[];
  const nomeMaq = (id: string | null) => {
    const m = (maqs ?? []).find((x) => x.id === id);
    return m ? (m.operadora ? `${m.operadora} · ${m.nome}` : m.nome) : "todas as máquinas";
  };
  // Lançamentos pagos que o banco não mostra (dentro do período coberto pelos extratos).
  const cob = f?.cobertura;
  const semExtrato = cob?.de && cob?.ate
    ? lancs.filter((l) => l.pago_em && l.pago_em >= cob.de! && l.pago_em <= cob.ate! && !casados.has(l.id) && !["debito", "credito", "dinheiro"].includes(l.forma ?? ""))
    : [];
  const divergencias = (f?.linhas.pendentes ?? 0) + (f?.sem_extrato.quantidade ?? 0) + (f?.recebiveis_atrasados.quantidade ?? 0) + (f?.saldo && Number(f.saldo.diferenca) !== 0 ? 1 : 0);
  const url = (c: string) => `/financeiro/conciliacao?conta=${c}&de=${de}&ate=${ate}`;

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="titulo-pagina">Conciliação bancária e Pix</h1>
      <p className="mt-1 text-apagado">Importe o extrato do banco: o sistema casa cada linha com o que já está lançado (Pix, boleto, transferência e repasse do cartão). O que sobrar são as divergências para resolver antes de fechar o mês.</p>

      <form method="get" className="mt-4 flex flex-wrap items-end gap-2">
        <div><label className="rotulo" htmlFor="conta">Conta</label>
          <select id="conta" name="conta" defaultValue={conta.id} className="campo">
            {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
        <div><label className="rotulo" htmlFor="de">De</label><input id="de" name="de" type="date" defaultValue={de} className="campo" /></div>
        <div><label className="rotulo" htmlFor="ate">Até</label><input id="ate" name="ate" type="date" defaultValue={ate} className="campo" /></div>
        <button className="botao" type="submit">Ver</button>
        {contas.length > 1 && contas.filter((c) => c.id !== conta.id).map((c) => <Link key={c.id} href={url(c.id)} className="botao-secundario">{c.nome}</Link>)}
      </form>

      {/* Fechamento do período */}
      <section className={`mt-6 cartao p-4 ${divergencias ? "border-ferrugem/60" : "border-verde/60"}`}>
        <h2 className="flex items-center gap-2 font-display text-xl font-bold uppercase tracking-wide text-papel">
          {divergencias ? <AlertTriangle size={18} className="text-ferrugem" aria-hidden /> : <CheckCircle2 size={18} className="text-verde" aria-hidden />}
          Fechamento de {data(de)} a {data(ate)}
        </h2>
        {erroFech && <p className="mt-2 text-ferrugem" role="alert">Não deu para calcular o fechamento. Recarregue a página.</p>}
        {f && (
          <>
            {f.linhas.total === 0 ? (
              <p className="mt-2 text-apagado">Nenhum extrato importado neste período para {conta.nome}.</p>
            ) : (
              <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                <li className="text-papel">{f.linhas.conciliadas} de {f.linhas.total} linha(s) do banco casadas · {f.linhas.ignoradas} deixada(s) de fora</li>
                <li className={f.linhas.pendentes ? "text-ferrugem" : "text-verde"}>
                  {f.linhas.pendentes ? `${f.linhas.pendentes} no banco e não no sistema (entradas ${moeda(f.linhas.pendentes_entrada)}, saídas ${moeda(f.linhas.pendentes_saida)})` : "Tudo que está no banco está no sistema"}
                </li>
                <li className={f.sem_extrato.quantidade ? "text-ferrugem" : "text-verde"}>
                  {f.sem_extrato.quantidade ? `${f.sem_extrato.quantidade} lançado(s) no sistema e não no banco (entradas ${moeda(f.sem_extrato.entradas)}, saídas ${moeda(f.sem_extrato.saidas)})` : "Tudo que está pago no sistema aparece no banco"}
                  {cob?.de && <span className="text-apagado"> · período dos extratos: {data(cob.de)} a {data(cob.ate)}</span>}
                </li>
                <li className={f.recebiveis_atrasados.quantidade ? "text-ferrugem" : "text-verde"}>
                  {f.recebiveis_atrasados.quantidade ? <>{f.recebiveis_atrasados.quantidade} repasse(s) de cartão atrasado(s), {moeda(f.recebiveis_atrasados.valor)} (<Link className="underline" href="/financeiro/recebiveis">ver recebíveis</Link>)</> : "Nenhum repasse de cartão atrasado"}
                </li>
                {f.saldo && (
                  <li className={Number(f.saldo.diferenca) ? "text-ferrugem sm:col-span-2" : "text-verde sm:col-span-2"}>
                    Saldo em {data(f.saldo.data)}: banco {moeda(f.saldo.banco)} · sistema {moeda(f.saldo.sistema)}
                    {Number(f.saldo.diferenca) ? ` · diferença ${moeda(f.saldo.diferenca)} (confira o saldo inicial da conta em Cadastros)` : " · batem"}
                  </li>
                )}
              </ul>
            )}
          </>
        )}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Importar extrato de {conta.nome}</h2>
          <ImportarExtrato conta={conta.id} />
          <FormAcao acao={conciliarAutomatico} className="mt-2" botao="Tentar casar de novo" botaoClasse="botao-secundario" enviando="Casando...">
            <input type="hidden" name="conta" value={conta.id} />
          </FormAcao>
        </section>
        <section>
          <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Últimos extratos</h2>
          <ul className="cartao divide-y divide-borda text-sm">
            {(extratos ?? []).length === 0 && <li className="p-3 text-apagado">Nenhum ainda.</li>}
            {(extratos ?? []).map((e) => (
              <li key={e.id} className="flex flex-wrap gap-2 px-3 py-2">
                <span className="text-papel">{e.arquivo}</span>
                <span className="text-apagado">{data(e.inicio)} a {data(e.fim)}</span>
                <span className="ml-auto text-xs text-apagado">{e.novas} nova(s) de {e.linhas}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-apagado">Para o repasse do cartão casar, diga em cada máquina a conta onde o dinheiro cai (Cadastros do financeiro).</p>
        </section>
      </div>

      <section className="mt-8">
        <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">No banco e não no sistema ({pendentes.length})</h2>
        {pendentes.length === 0 && <p className="text-apagado">Nada pendente.</p>}
        <ul className="grid gap-3">
          {pendentes.map((l) => {
            const sugL = sugerirLancamentos(l, lancs, casados);
            const sugR = sugerirRecebiveis(l, recs);
            const cats = categorias.filter((c) => c.tipo === (l.valor > 0 ? "entrada" : "saida"));
            return (
              <li key={l.id} className="cartao p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-apagado">{data(l.data)}</span>
                  <span className="text-papel">{l.descricao}</span>
                  {l.documento && <span className="font-mono text-xs text-apagado">doc {l.documento}</span>}
                  <span className={`ml-auto font-mono ${l.valor > 0 ? "text-verde" : "text-ferrugem"}`}>{moeda(l.valor)}</span>
                </div>
                {l.observacao && <p className="text-xs text-apagado">{l.observacao}</p>}
                {(sugL.length > 0 || sugR.length > 0) && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {sugL.map((s) => (
                      <BotaoAcao key={s.id} acao={casarLancamento} campos={{ linha: l.id, lancamento: s.id }} titulo="Casar com este lançamento">
                        Casar: {s.descricao} ({data(s.pago_em ?? s.vencimento)}{s.pago_em ? "" : ", em aberto"}{s.forma ? `, ${FORMAS[s.forma as FormaPagamento] ?? s.forma}` : ""})
                      </BotaoAcao>
                    ))}
                    {sugR.map((s) => (
                      <BotaoAcao key={s.ids.join(",")} acao={casarRecebiveis} campos={{ linha: l.id, ids: s.ids.join(",") }} titulo="Casar com o repasse do cartão">
                        Repasse do cartão: {s.ids.length} recebível(is) de {data(s.dia)}, {nomeMaq(s.maquina_id)}
                      </BotaoAcao>
                    ))}
                  </div>
                )}
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-apagado">Não está no sistema? Criar lançamento ou deixar de fora</summary>
                  <div className="mt-2 grid gap-3 lg:grid-cols-2">
                    <FormAcao acao={criarDaLinha} className="grid gap-2 sm:grid-cols-2" botao="Criar lançamento pago">
                      <input type="hidden" name="linha" value={l.id} />
                      <Campo rotulo="Descrição" name="descricao" defaultValue={l.descricao} id={`d-${l.id}`} />
                      <div>
                        <label className="rotulo" htmlFor={`c-${l.id}`}>Categoria</label>
                        <select id={`c-${l.id}`} name="categoria" className="campo" defaultValue="">
                          <option value="">—</option>
                          {cats.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                        </select>
                      </div>
                    </FormAcao>
                    <FormAcao acao={ignorarLinha} className="grid gap-2" botao="Deixar de fora" botaoClasse="botao-secundario">
                      <input type="hidden" name="linha" value={l.id} />
                      <Campo rotulo="Motivo" name="motivo" placeholder="Ex.: transferência entre contas da oficina" required id={`m-${l.id}`} />
                    </FormAcao>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      {semExtrato.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">No sistema e não no banco ({semExtrato.length})</h2>
          <p className="mb-2 text-sm text-apagado">Pagos nesta conta e sem linha no extrato. Confira se a data ou a conta estão certas, ou se o pagamento não aconteceu.</p>
          <ul className="cartao divide-y divide-borda text-sm">
            {semExtrato.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="font-mono text-apagado">{data(l.pago_em)}</span>
                <span className="text-papel">{l.descricao}</span>
                {l.forma && <span className="rounded bg-parede px-1.5 text-xs">{FORMAS[l.forma as FormaPagamento] ?? l.forma}</span>}
                <span className={`ml-auto font-mono ${l.tipo === "entrada" ? "text-verde" : "text-ferrugem"}`}>{l.tipo === "entrada" ? "" : "−"}{moeda(l.valor)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Resolvidas ({resolvidas.length})</h2>
        <ul className="cartao divide-y divide-borda text-sm">
          {resolvidas.length === 0 && <li className="p-3 text-apagado">Nada ainda.</li>}
          {resolvidas.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="font-mono text-apagado">{data(l.data)}</span>
              <span className="text-papel">{l.descricao}</span>
              <span className="rounded bg-parede px-1.5 text-xs">{l.situacao === "ignorada" ? "de fora" : COMO[l.como ?? ""] ?? "casada"}</span>
              {l.lancamentos?.descricao && <span className="text-xs text-apagado">↔ {l.lancamentos.descricao}</span>}
              {l.observacao && <span className="text-xs text-apagado">{l.observacao}</span>}
              <span className={`ml-auto font-mono ${l.valor > 0 ? "text-verde" : "text-ferrugem"}`}>{moeda(l.valor)}</span>
              <BotaoAcao acao={desfazerLinha} campos={{ linha: l.id }} titulo="Voltar para pendente">Desfazer</BotaoAcao>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
